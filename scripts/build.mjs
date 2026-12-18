// Construit les fichiers servis (dist/client) et leur liste d'empreintes
// (dist/manifest.json), que le contrôle d'intégrité compare au site en ligne.
// Sortie non minifiée et déterministe : n'importe qui peut relire ce qui est servi
// et reconstruire exactement les mêmes fichiers.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
// Node lit directement ce fichier TypeScript (types effacés) : une seule source pour le nom.
import { projectConfig } from "../src/project/config/index.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const client = join(dist, "client");

await rm(dist, { recursive: true, force: true });
await mkdir(client, { recursive: true });
await cp(join(root, "public"), client, { recursive: true });

// La page reprend le nom et la langue de la configuration.
const indexPath = join(client, "index.html");
const page = (await readFile(indexPath, "utf8"))
  .replaceAll("{{lang}}", projectConfig.lang)
  .replaceAll("{{name}}", projectConfig.name.display);
if (page.includes("{{")) throw new Error("index.html contient un champ non remplacé");
await writeFile(indexPath, page);

await build({
  absWorkingDir: root,
  entryPoints: [
    { in: "src/client/main.ts", out: "app" },
    { in: "src/client/styles/app.css", out: "app" },
  ],
  outdir: join(client, "assets"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022", "chrome111", "firefox114", "safari16.4"],
  minify: false,
  sourcemap: false,
  legalComments: "none",
  charset: "utf8",
  logLevel: "warning",
});

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => (entry.isDirectory() ? listFiles(join(directory, entry.name)) : [join(directory, entry.name)])),
  );
  return nested.flat().sort();
}

const manifest = {};
for (const file of await listFiles(client)) {
  const path = `/${relative(client, file).split(sep).join("/")}`;
  manifest[path] = createHash("sha256").update(await readFile(file)).digest("hex");
}
await writeFile(join(dist, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`dist/client : ${Object.keys(manifest).length} fichiers, empreintes dans dist/manifest.json`);
