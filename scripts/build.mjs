// Construit les fichiers servis (dist/client) et leur liste d'empreintes
// (dist/manifest.json), que le contrôle d'intégrité compare au site en ligne.
// La sortie est déterministe : depuis le même commit, n'importe qui obtient
// exactement les mêmes octets, et peut comparer leurs empreintes au site.
//
// `--watch` reconstruit à chaque modification, pour le développement.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build, context } from "esbuild";
// Node lit directement ce fichier TypeScript (types effacés) : une seule source pour le nom.
import { projectConfig } from "../src/project/config/index.ts";
import { say } from "./language.mjs";

const watch = process.argv.includes("--watch");
const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const client = join(dist, "client");
const assets = join(client, "assets");
const require = createRequire(import.meta.url);

/** Polices servies par le site : seul le jeu latin, qui couvre le français. */
const FONTS = [
  ["@fontsource-variable/geist/files/geist-latin-wght-normal.woff2", "geist.woff2"],
  ["@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2", "geist-mono.woff2"],
];

async function copyStatic() {
  await cp(join(root, "public"), client, { recursive: true });

  // La page reprend le nom et la description de la configuration. Sa langue avant
  // le script est celle par défaut ; le script la remplace par celle du visiteur.
  const indexPath = join(client, "index.html");
  const { name, fallbackLocale, description } = projectConfig;
  const page = (await readFile(indexPath, "utf8"))
    .replaceAll("{{lang}}", fallbackLocale)
    .replaceAll("{{name}}", name.display)
    .replaceAll("{{description}}", `${description.fr} ${description.en}`);
  if (page.includes("{{")) throw new Error(say("index.html contient un champ non remplacé", "index.html has a field left unreplaced"));
  await writeFile(indexPath, page);

  const fonts = join(assets, "fonts");
  await mkdir(fonts, { recursive: true });
  for (const [source, name] of FONTS) await copyFile(require.resolve(source), join(fonts, name));
  // Licence des polices (SIL OFL 1.1), qui doit les accompagner.
  await copyFile(require.resolve("@fontsource-variable/geist/LICENSE"), join(fonts, "LICENSE.txt"));
}

/** @type {import("esbuild").BuildOptions} */
const scriptOptions = {
  absWorkingDir: root,
  entryPoints: [{ in: "src/client/main.tsx", out: "app" }],
  outdir: assets,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022", "chrome111", "firefox114", "safari16.4"],
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  sourcemap: false,
  // Les licences des bibliothèques incluses restent publiées, à côté du script.
  legalComments: "linked",
  charset: "utf8",
  logLevel: "warning",
};

/** Tailwind compile la feuille de style à partir des classes trouvées dans src/client. */
function tailwind(extraArgs) {
  const cli = join(dirname(require.resolve("@tailwindcss/cli/package.json")), "dist/index.mjs");
  const args = [cli, "--input", "src/client/styles/app.css", "--output", join(assets, "app.css"), "--minify", ...extraArgs];
  return spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
}

function waitFor(child) {
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(say(`tailwindcss a échoué (code ${code})`, `tailwindcss failed (code ${code})`)))));
  });
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => (entry.isDirectory() ? listFiles(join(directory, entry.name)) : [join(directory, entry.name)])),
  );
  return nested.flat().sort();
}

async function writeManifest() {
  const manifest = {};
  for (const file of await listFiles(client)) {
    const path = `/${relative(client, file).split(sep).join("/")}`;
    manifest[path] = createHash("sha256").update(await readFile(file)).digest("hex");
  }
  await writeFile(join(dist, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return Object.keys(manifest).length;
}

// En continu, les fichiers sont remplacés sur place : le serveur local continue de les servir.
if (!watch) await rm(dist, { recursive: true, force: true });
await mkdir(assets, { recursive: true });
await copyStatic();

if (watch) {
  const scripts = await context(scriptOptions);
  await scripts.watch();
  // « always » : sans terminal (lancé par dev.mjs), Tailwind cesserait sinon de surveiller.
  const styles = tailwind(["--watch=always"]);
  const stop = async () => {
    styles.kill();
    await scripts.dispose();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  console.log(say("dist/client : reconstruit à chaque modification (Ctrl+C pour arrêter)", "dist/client: rebuilt on every change (Ctrl+C to stop)"));
} else {
  await Promise.all([build(scriptOptions), waitFor(tailwind([]))]);
  const count = await writeManifest();
  console.log(say(`dist/client : ${count} fichiers, empreintes dans dist/manifest.json`, `dist/client: ${count} files, hashes in dist/manifest.json`));
}
