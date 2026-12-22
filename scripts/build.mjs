// Construit les fichiers servis (dist/client) et leur liste d'empreintes
// (dist/manifest.json), que le contrôle d'intégrité compare au site en ligne.
// La sortie est déterministe : depuis le même commit, n'importe qui obtient
// exactement les mêmes octets, et peut comparer leurs empreintes au site.
//
// `--watch` reconstruit à chaque modification, pour le développement.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, parse, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build, context } from "esbuild";
// Node lit directement ce fichier TypeScript (types effacés) : une seule source pour le nom.
import { projectConfig } from "../src/project/config/index.ts";
import { assetCacheControl, HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../src/shared/security-headers.ts";
import { commitOf } from "./commit.mjs";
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

async function sha256(file) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

async function copyStatic() {
  await cp(join(root, "public"), client, { recursive: true });
  const securityTxt = securityTxtContent();
  if (securityTxt !== null) {
    await mkdir(join(client, ".well-known"), { recursive: true });
    await writeFile(join(client, ".well-known", "security.txt"), securityTxt);
  }

  const fonts = join(assets, "fonts");
  await mkdir(fonts, { recursive: true });
  for (const [source, name] of FONTS) await copyFile(require.resolve(source), join(fonts, name));
  // Licence des polices (SIL OFL 1.1), qui doit les accompagner.
  await copyFile(require.resolve("@fontsource-variable/geist/LICENSE"), join(fonts, "LICENSE.txt"));
}

/**
 * /.well-known/security.txt (RFC 9116) : où signaler une faille. Le signalement privé de
 * GitHub, comme le dit SECURITY.md, ou à défaut l'adresse de signalement.
 */
function securityTxtContent() {
  const { domain, sourceUrl, contact } = projectConfig;
  let reach = null;
  if (sourceUrl !== null) reach = `${sourceUrl}/security/advisories/new`;
  else if (contact.abuse !== null) reach = `mailto:${contact.abuse}`;
  if (reach === null) return null;
  return [
    `Contact: ${reach}`,
    `Expires: ${contact.securityTxtExpires}`,
    "Preferred-Languages: fr, en",
    `Canonical: https://${domain}/.well-known/security.txt`,
    ...(sourceUrl === null ? [] : [`Policy: ${sourceUrl}/blob/main/SECURITY.md`]),
    "",
  ].join("\n");
}

/** Un texte de la configuration, posé dans un attribut entre guillemets. */
function attribute(text) {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * Écrit la page. Elle reprend le nom, la description et l'aperçu de la configuration, dans la
 * langue par défaut : c'est aussi celle de la page avant le script, qui la remplace par celle
 * du visiteur.
 */
async function writePage(script, style) {
  const { name, fallbackLocale, description, domain, preview } = projectConfig;
  const page = (await readFile(join(root, "public", "index.html"), "utf8"))
    .replace(/^[ \t]*\{\{robots\}\}\n/m, preview.indexed ? "" : '    <meta name="robots" content="noindex, nofollow" />\n')
    .replaceAll("{{lang}}", fallbackLocale)
    .replaceAll("{{name}}", attribute(name.display))
    .replaceAll("{{description}}", attribute(description[fallbackLocale]))
    .replaceAll("{{url}}", `https://${domain}${projectConfig.paths.open}`)
    .replaceAll("{{image}}", `https://${domain}${preview.image}`)
    .replaceAll("{{imageAlt}}", attribute(`${name.display}. ${preview.headline[fallbackLocale].join(" ")}`))
    .replaceAll("{{script}}", `/assets/${script}`)
    .replaceAll("{{style}}", `/assets/${style}`);
  if (page.includes("{{")) throw new Error(say("index.html contient un champ non remplacé", "index.html has a field left unreplaced"));
  await writeFile(join(client, "index.html"), page);
}

/**
 * Met dans le nom d'un fichier l'empreinte de son contenu. Sous un nom fixe, Safari reprend
 * celui qu'il a déjà, même quand le serveur demande de vérifier s'il a changé : un onglet
 * restauré, ou un second lien ouvert dans le même onglet, garderait l'ancien script après
 * une mise à jour.
 */
async function fingerprint(file) {
  const { name, ext } = parse(file);
  const unique = `${name}-${(await sha256(join(assets, file))).slice(0, 16)}${ext}`;
  await rename(join(assets, file), join(assets, unique));
  return unique;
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
  // Le commit est le seul fait extérieur au code : le même dépôt, au même commit, rend les mêmes octets.
  define: { "process.env.NODE_ENV": '"production"', BUILD_COMMIT: JSON.stringify(commitOf(root)) },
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
  return nested.flat().toSorted();
}

/** Chaque fichier servi, avec son adresse. `_headers` est lu par Cloudflare, jamais servi. */
async function servedFiles() {
  const files = await listFiles(client);
  return files.map((file) => ({ file, path: `/${relative(client, file).split(sep).join("/")}` })).filter(({ path }) => path !== "/_headers");
}

/**
 * Les en-têtes des fichiers que Cloudflare sert sans appeler le Worker, tirés des mêmes
 * constantes que les siens. Chaque règle qui fixe Cache-Control commence par l'effacer :
 * sans cela, Cloudflare joindrait sa valeur à celle d'une autre règle, ou à la sienne.
 */
async function writeHeaders() {
  const security = Object.entries({ ...SECURITY_HEADERS, ...HTTPS_ONLY_HEADERS }).map(([name, value]) => `  ${name}: ${value}`);
  const rules = [["/*", ...security].join("\n")];
  const cache = (path, value) => rules.push(`${path}\n  ! Cache-Control\n  Cache-Control: ${value}`);
  cache("/", PAGE_CACHE_CONTROL);
  for (const { path } of await servedFiles()) if (path !== "/index.html") cache(path, assetCacheControl(path));
  await writeFile(join(client, "_headers"), `${rules.join("\n\n")}\n`);
}

async function writeManifest() {
  const manifest = {};
  for (const { file, path } of await servedFiles()) manifest[path] = await sha256(file);
  await writeFile(join(dist, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return Object.keys(manifest).length;
}

// En continu, les fichiers sont remplacés sur place : le serveur local continue de les servir.
if (!watch) await rm(dist, { recursive: true, force: true });
await mkdir(assets, { recursive: true });
await copyStatic();

if (watch) {
  await writePage("app.js", "app.css");
  const scripts = await context(scriptOptions);
  await scripts.rebuild();
  await writeHeaders();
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
  await writePage(await fingerprint("app.js"), await fingerprint("app.css"));
  await writeHeaders();
  const count = await writeManifest();
  console.log(say(`dist/client : ${count} fichiers, empreintes dans dist/manifest.json`, `dist/client: ${count} files, hashes in dist/manifest.json`));
}
