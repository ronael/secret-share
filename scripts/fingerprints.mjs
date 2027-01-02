// L'empreinte des fichiers construits. La construction les écrit, la CI les publie, la mise en ligne les
// recompte sur ce qu'elle a reçu avant de l'envoyer à Cloudflare, et scripts/image.mjs dans l'image Docker.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { say } from "./language.mjs";

export async function sha256(file) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

export async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return listFiles(path);
      // Un lien aurait l'empreinte du fichier où il mène ici, et mènerait ailleurs, ou nulle part, une fois parti.
      if (!entry.isFile()) throw new Error(say(`${path} n'est ni un fichier, ni un dossier`, `${path} is neither a file nor a folder`));
      return [path];
    }),
  );
  return nested.flat().toSorted();
}

/**
 * Les dossiers que wrangler envoie tels quels (`assets.directory` de ses deux configurations), et celui de
 * l'image Docker (Dockerfile).
 */
const SENT_FOLDERS = ["client", "dashboard", "server"];

/** La liste, dans dist/, de tout ce qui part, en ligne ou dans l'image Docker. */
export const SENT_LIST = "deployment.json";

/** Chaque fichier de ces dossiers de `root`, avec son empreinte : « client/index.html »… */
export async function fingerprints(root, folders) {
  const files = await Promise.all(folders.map((folder) => listFiles(join(root, folder))));
  const list = {};
  for (const file of files.flat()) list[relative(root, file).split(sep).join("/")] = await sha256(file);
  return list;
}

/**
 * Chaque fichier qui part, avec son empreinte. `_headers` en est, que Cloudflare lit sans jamais le servir :
 * c'est lui qui pose les en-têtes de sécurité des pages.
 */
export const sentFiles = (dist) => fingerprints(dist, SENT_FOLDERS);

/** Les fichiers qui manquent, qui sont en trop ou qui ont changé, d'une liste d'empreintes à l'autre. */
export const differences = (expected, received) => [...new Set([...Object.keys(expected), ...Object.keys(received)])].filter((file) => expected[file] !== received[file]);
