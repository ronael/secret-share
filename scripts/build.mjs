// Construit les fichiers servis (dist/client) et leur liste d'empreintes
// (dist/manifest.json), que le contrôle d'intégrité compare au site en ligne.
// La sortie est déterministe : depuis le même commit, n'importe qui obtient
// exactement les mêmes octets, et peut comparer leurs empreintes au site.
//
// Construit aussi le tableau de bord privé (dist/dashboard), que sert un autre Worker, l'outil en
// ligne de commande (dist/cli, par build-cli.mjs) et le service pour une machine ordinaire
// (dist/server, par build-server.mjs) : rien d'eux n'entre dans les fichiers du site, ni dans leur
// liste d'empreintes. Une autre liste, dist/deployment.json, donne tout ce qui part, tableau, en-têtes et
// service sans Cloudflare compris : la mise en ligne et l'image Docker s'y comparent (scripts/fingerprints.mjs).
//
// `--watch` reconstruit le site à chaque modification, pour le développement ; avec
// `--dashboard`, le tableau de bord aussi, et sa page d'exemple (src/dashboard/client/example).
import { spawn } from "node:child_process";
import { appendFile, copyFile, cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, parse, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build, context } from "esbuild";
// Node lit directement ce fichier TypeScript (types effacés) : une seule source pour le nom.
import { DASHBOARD_HEADERS } from "../src/dashboard/headers.ts";
import { projectConfig } from "../src/project/config/index.ts";
import { assetCacheControl, HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../src/shared/security-headers.ts";
import { buildCli } from "./build-cli.mjs";
import { buildServer, withInstance } from "./build-server.mjs";
import { commitOf } from "./commit.mjs";
import { listFiles, SENT_LIST, sentFiles, sha256 } from "./fingerprints.mjs";
import { say } from "./language.mjs";
import { fill, sitemap, sitemapLine, UNKNOWN_PAGE_FILE, writtenPages } from "./pages.mjs";

const watch = process.argv.includes("--watch");
const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const require = createRequire(import.meta.url);

/**
 * @typedef {{ out: string, assets: string, page: string, script: string, style: string, headers: Readonly<Record<string, string>> }} Target
 * Une page et ses fichiers : où ils vont, de quoi ils partent, et les en-têtes qui les protègent.
 */

/** @type {Target} Le site public. */
const site = {
  out: join(dist, "client"),
  assets: join(dist, "client", "assets"),
  page: "public/index.html",
  script: "src/client/main.tsx",
  style: "src/client/styles/app.css",
  headers: SECURITY_HEADERS,
};

/** @type {Target} Le tableau de bord privé (wrangler.dashboard.jsonc). */
const dashboard = {
  out: join(dist, "dashboard"),
  assets: join(dist, "dashboard", "assets"),
  page: "src/dashboard/client/index.html",
  script: "src/dashboard/client/main.tsx",
  style: "src/dashboard/client/styles/dashboard.css",
  headers: DASHBOARD_HEADERS,
};
/** Ce que sert le service installé chez soi : les fichiers du site, moins ce qui n'est vrai que de l'officiel. Ses pages s'écrivent à son démarrage. */
const ownSite = { out: join(dist, "server", "site"), assets: join(dist, "server", "site", "assets") };
/** Le même, rempli de données inventées, pour en voir chaque état. En développement seulement. */
const EXAMPLE = { page: "example.html", script: "src/dashboard/client/example/main.tsx" };
/** La page du tableau de bord aux adresses inconnues : elle n'a pas de script. */
const DASHBOARD_UNKNOWN_PAGE = "src/dashboard/client/404.html";

const targets = !watch || process.argv.includes("--dashboard") ? [site, dashboard] : [site];

/** Polices servies par le site : seul le jeu latin, qui couvre le français. */
const FONTS = [
  ["@fontsource-variable/geist/files/geist-latin-wght-normal.woff2", "geist.woff2"],
  ["@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2", "geist-mono.woff2"],
];

/** Le nom d'un fichier, suivi de l'empreinte de son contenu : le navigateur peut le garder sans plus rien redemander. */
function uniqueName(file, hash) {
  const { name, ext } = parse(file);
  return `${name}-${hash.slice(0, 16)}${ext}`;
}

/**
 * Le nom servi de chaque police : celui de FONTS en continu, et sinon un nom qui suit son contenu.
 * Revérifiée à chaque visite, une police arrive après le texte, qui change alors de dessin sous les
 * yeux ; et quand le site répond aussitôt qu'elle n'a pas changé, Safari 27 peut ne jamais finir de
 * charger la page.
 */
const fontNames = new Map();
for (const [source, name] of FONTS) fontNames.set(name, watch ? name : uniqueName(name, await sha256(require.resolve(source))));

/** Une page ou une feuille de style, où chaque police prend son nom servi. */
const withFonts = (text) => [...fontNames].reduce((changed, [name, served]) => changed.replaceAll(`/assets/fonts/${name}`, `/assets/fonts/${served}`), text);

async function copySite() {
  await cp(join(root, "public"), site.out, { recursive: true });
  if (projectConfig.preview.indexed) {
    await writeFile(join(site.out, "sitemap.xml"), sitemap());
    await appendFile(join(site.out, "robots.txt"), `\n${sitemapLine}\n`);
  }
  const securityTxt = securityTxtContent();
  if (securityTxt !== null) {
    await mkdir(join(site.out, ".well-known"), { recursive: true });
    await writeFile(join(site.out, ".well-known", "security.txt"), securityTxt);
  }
}

/** Le tableau de bord ne reprend du site que ses icônes. */
async function copyIcons() {
  for (const icon of ["favicon.ico", "favicon.svg", "apple-touch-icon.png"]) await copyFile(join(root, "public", icon), join(dashboard.out, icon));
}

async function copyFonts({ assets }) {
  const fonts = join(assets, "fonts");
  await mkdir(fonts, { recursive: true });
  for (const [source, name] of FONTS) await copyFile(require.resolve(source), join(fonts, fontNames.get(name)));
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

/**
 * Ce qu'une balise dit d'un fichier : son adresse et, dès qu'il ne change plus, son empreinte. Le
 * navigateur refuse alors tout autre contenu, même gardé en cache sous ce nom : vérifier la page
 * suffit à vérifier le code qu'elle exécute.
 */
function reference(attribute, { name, integrity }) {
  const address = `${attribute}="/assets/${name}"`;
  return integrity === undefined ? address : `${address} integrity="${integrity}"`;
}

/** Écrit les pages publiques du site : `code` est src/client/plain.tsx, compilé, qu'on exécute ici. */
async function writePages(code, script, style) {
  const template = withFonts(await readFile(join(root, site.page), "utf8"));
  const plain = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  for (const { file, html } of writtenPages({ template, script: reference("src", script), style: reference("href", style), ...plain })) {
    await mkdir(dirname(join(site.out, file)), { recursive: true });
    await writeFile(join(site.out, file), html);
  }
}

/** Écrit une page du tableau de bord, la même pour tous : son script la traduit, ou elle parle les deux langues. */
async function writeDashboardPage(page, output, script, style) {
  const template = withFonts(await readFile(join(root, page), "utf8"));
  await writeFile(join(dashboard.out, output), fill(template, { lang: projectConfig.fallbackLocale, name: projectConfig.name.display, script: reference("src", script), style: reference("href", style) }));
}

async function writeDashboard(script, style) {
  await writeDashboardPage(dashboard.page, "index.html", script, style);
  await writeDashboardPage(DASHBOARD_UNKNOWN_PAGE, UNKNOWN_PAGE_FILE, script, style);
}

/**
 * Met dans le nom d'un fichier l'empreinte de son contenu. Sous un nom fixe, Safari reprend
 * celui qu'il a déjà, même quand le serveur demande de vérifier s'il a changé : un onglet
 * restauré, ou un second lien ouvert dans le même onglet, garderait l'ancien script après
 * une mise à jour.
 */
async function fingerprint({ assets }, file) {
  const hash = await sha256(join(assets, file));
  const unique = uniqueName(file, hash);
  await rename(join(assets, file), join(assets, unique));
  return { name: unique, integrity: `sha256-${Buffer.from(hash, "hex").toString("base64")}` };
}

/** @returns {import("esbuild").BuildOptions} */
const scriptOptions = ({ assets }, script, out) => ({
  absWorkingDir: root,
  entryPoints: [{ in: script, out }],
  outdir: assets,
  bundle: true,
  format: "esm",
  platform: "browser",
  // La syntaxe seulement : une fonction que ces versions n'ont pas n'est ni remplacée ni signalée.
  // Firefox s'arrête à la 115 sur Windows 7 et macOS 10.14.
  target: ["es2022", "chrome111", "firefox115", "safari16.4"],
  jsx: "automatic",
  // Le commit est le seul fait extérieur au code : le même dépôt, au même commit, rend les mêmes octets.
  define: { "process.env.NODE_ENV": '"production"', BUILD_COMMIT: JSON.stringify(commitOf(root)) },
  minify: true,
  sourcemap: false,
  // Les licences des bibliothèques incluses restent publiées, à côté du script.
  legalComments: "linked",
  charset: "utf8",
  logLevel: "warning",
});

/** De quoi écrire les pages sans script : du code pour ce programme, qui n'est pas servi. */
const plainOptions = { ...scriptOptions(site, "src/client/plain.tsx", "plain"), write: false, minify: false, legalComments: "none" };

/** Tailwind compile une feuille de style à partir des classes trouvées dans les dossiers qu'elle nomme. */
function tailwind({ style, assets }, extraArgs) {
  const cli = join(dirname(require.resolve("@tailwindcss/cli/package.json")), "dist/index.mjs");
  const args = [cli, "--input", style, "--output", join(assets, "app.css"), "--minify", ...extraArgs];
  return spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
}

function waitFor(child) {
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(say(`tailwindcss a échoué (code ${code})`, `tailwindcss failed (code ${code})`)))));
  });
}

/** Chaque fichier servi, avec son adresse. `_headers` est lu par Cloudflare, jamais servi. */
async function servedFiles({ out }) {
  const files = await listFiles(out);
  return files.map((file) => ({ file, path: `/${relative(out, file).split(sep).join("/")}` })).filter(({ path }) => path !== "/_headers");
}

/**
 * Les en-têtes de ce que Cloudflare sert sans appeler le Worker, tirés des mêmes constantes que
 * les siens. La règle générale vaut seule pour les pages, et pour toute adresse inconnue : rien
 * n'en est gardé. Chaque autre fichier a sa durée, et sa règle commence par effacer Cache-Control :
 * sans cela, Cloudflare joindrait sa valeur à celle de la règle générale, ou à la sienne.
 */
async function writeHeaders(target) {
  const security = Object.entries({ ...target.headers, ...HTTPS_ONLY_HEADERS }).map(([name, value]) => `  ${name}: ${value}`);
  const kept = (value) => ["  ! Cache-Control", `  Cache-Control: ${value}`];
  const files = (await servedFiles(target)).filter(({ path }) => !path.endsWith(".html"));
  const rules = [["/*", ...security, ...kept(PAGE_CACHE_CONTROL)], ...files.map(({ path }) => [path, ...kept(assetCacheControl(path))])];
  await writeFile(join(target.out, "_headers"), `${rules.map((lines) => lines.join("\n")).join("\n\n")}\n`);
}

/** Écrit une liste d'empreintes ; rend le nombre de fichiers. */
async function writeList(name, list) {
  await writeFile(join(dist, name), `${JSON.stringify(list, null, 2)}\n`);
  return Object.keys(list).length;
}

async function writeManifest() {
  const manifest = {};
  for (const { file, path } of await servedFiles(site)) manifest[path] = await sha256(file);
  return writeList("manifest.json", manifest);
}

/** Construit le script et la feuille de style d'une page, une fois pour toutes, sous des noms qui portent l'empreinte de leur contenu. */
async function buildOnce(target) {
  await Promise.all([build(scriptOptions(target, target.script, "app")), waitFor(tailwind(target, []))]);
  const style = join(target.assets, "app.css");
  await writeFile(style, withFonts(await readFile(style, "utf8")));
  return [await fingerprint(target, "app.js"), await fingerprint(target, "app.css")];
}

/** Rend la feuille de style, que le service installé chez soi sert aussi. */
async function buildSite() {
  const [names, plain] = await Promise.all([buildOnce(site), build(plainOptions)]);
  await writePages(plain.outputFiles[0].contents, ...names);
  return names[1];
}

/** Le service installé chez soi, et ses fichiers : le même script, qui lit dans la page de quel site il s'agit. */
async function buildOwnSite(style) {
  await copyFonts(ownSite);
  await cp(join(root, "src/server/public"), ownSite.out, { recursive: true });
  await copyFile(join(root, "public", "robots.txt"), join(ownSite.out, "robots.txt"));
  await copyFile(join(site.assets, style.name), join(ownSite.assets, style.name));
  await build({ ...scriptOptions(ownSite, site.script, "app"), plugins: [withInstance(root, "src/client/core/instance.ts")] });
  const script = await fingerprint(ownSite, "app.js");
  const template = withFonts(await readFile(join(root, site.page), "utf8"));
  await buildServer(root, { template, script: reference("src", script), style: reference("href", style) });
}

async function buildDashboard() {
  await writeDashboard(...(await buildOnce(dashboard)));
}

/** En continu, les pages sans script s'écrivent à chaque fois que leur code est recompilé. */
const rewritePages = {
  name: "pages",
  setup({ onEnd }) {
    onEnd(({ outputFiles = [] }) => (outputFiles[0] === undefined ? undefined : writePages(outputFiles[0].contents, { name: "app.js" }, { name: "app.css" })));
  },
};

/** Reconstruit une page à chaque modification ; rend de quoi arrêter. */
async function keepBuilding(target) {
  const entries = [scriptOptions(target, target.script, "app")];
  if (target === dashboard) {
    await writeDashboard({ name: "app.js" }, { name: "app.css" });
    await writeDashboardPage(target.page, EXAMPLE.page, { name: "example.js" }, { name: "app.css" });
    entries.push(scriptOptions(target, EXAMPLE.script, "example"));
  } else {
    entries.push({ ...plainOptions, plugins: [rewritePages] });
  }
  const scripts = await Promise.all(entries.map((options) => context(options)));
  for (const script of scripts) await script.rebuild();
  for (const script of scripts) await script.watch();
  // « always » : sans terminal (lancé par dev.mjs), Tailwind cesserait sinon de surveiller.
  const styles = tailwind(target, ["--watch=always"]);
  return () => {
    styles.kill();
    return Promise.all(scripts.map((script) => script.dispose()));
  };
}

// En continu, les fichiers sont remplacés sur place : le serveur local continue de les servir.
if (!watch) await rm(dist, { recursive: true, force: true });
for (const target of targets) {
  await mkdir(target.assets, { recursive: true });
  await copyFonts(target);
}
await copySite();
if (targets.includes(dashboard)) await copyIcons();

if (watch) {
  const stops = [];
  for (const target of targets) stops.push(await keepBuilding(target));
  await Promise.all(targets.map(writeHeaders));
  const stop = async () => {
    await Promise.all(stops.map((end) => end()));
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const folders = targets.map(({ out }) => relative(root, out)).join(", ");
  console.log(say(`${folders} : reconstruit à chaque modification (Ctrl+C pour arrêter)`, `${folders}: rebuilt on every change (Ctrl+C to stop)`));
} else {
  const [style] = await Promise.all([buildSite(), buildDashboard()]);
  await Promise.all(targets.map(writeHeaders));
  const count = await writeManifest();
  console.log(say(`dist/client : ${count} fichiers, empreintes dans dist/manifest.json`, `dist/client: ${count} files, hashes in dist/manifest.json`));
  console.log(say("dist/dashboard : le tableau de bord privé", "dist/dashboard: the private dashboard"));
  await buildCli(root);
  console.log(say("dist/cli : l'outil en ligne de commande, prêt pour npm", "dist/cli: the command line tool, ready for npm"));
  await buildOwnSite(style);
  await writeList(SENT_LIST, await sentFiles(dist));
  console.log(say("dist/server : le service sans Cloudflare, à lancer par « pnpm start »", 'dist/server: the service without Cloudflare, started by "pnpm start"'));
}
