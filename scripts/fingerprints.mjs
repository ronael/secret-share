// L'empreinte des fichiers construits. La construction les écrit, la CI les publie, et la mise en ligne
// les recompte sur ce qu'elle a reçu avant de l'envoyer à Cloudflare.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

export async function sha256(file) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

export async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => (entry.isDirectory() ? listFiles(join(directory, entry.name)) : [join(directory, entry.name)])),
  );
  return nested.flat().toSorted();
}

/** Les dossiers que wrangler envoie, tels quels : `assets.directory` de ses deux configurations. */
export const SENT_FOLDERS = ["client", "dashboard"];

/** La liste, dans dist/, de tout ce qui part en ligne. */
export const SENT_LIST = "deployment.json";

/**
 * Chaque fichier qui part, avec son empreinte : « client/index.html »… `_headers` en est, que Cloudflare
 * lit sans jamais le servir : c'est lui qui pose les en-têtes de sécurité des pages.
 */
export async function sentFiles(dist) {
  const files = await Promise.all(SENT_FOLDERS.map((folder) => listFiles(join(dist, folder))));
  const list = {};
  for (const file of files.flat()) list[relative(dist, file).split(sep).join("/")] = await sha256(file);
  return list;
}

/** Les fichiers qui manquent, qui sont en trop ou qui ont changé, d'une liste d'empreintes à l'autre. */
export const differences = (expected, received) => [...new Set([...Object.keys(expected), ...Object.keys(received)])].filter((file) => expected[file] !== received[file]);
