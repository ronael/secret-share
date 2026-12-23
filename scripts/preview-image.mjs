// Dessine l'image d'aperçu du lien dans chaque langue (public/og.png, public/og-fr.png,
// 1200 × 630) : ce qu'affiche une messagerie ou un réseau quand on y colle l'adresse du
// site, ou celle d'un secret, qui montre toujours l'anglais.
// Le titre vient de projectConfig.preview, les couleurs de app.css et la police du
// paquet du site : relancez « pnpm preview-image » après avoir changé l'un d'eux.
// Le Chrome de la machine fait le rendu : rien n'est téléchargé.
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { projectConfig } from "../src/project/config/index.ts";
import { say } from "./language.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const WIDTH = 1200;
const HEIGHT = 630;

/** Les couleurs du thème clair, lues dans le premier bloc :root de la feuille du site. */
async function lightTokens() {
  const css = await readFile(`${root}src/client/styles/app.css`, "utf8");
  const start = css.indexOf(":root {");
  const body = css.slice(start, css.indexOf("}", start));
  const read = (name) => {
    const match = new RegExp(`${name}:\\s*([^;]+);`).exec(body);
    if (match === null) throw new Error(say(`app.css : ${name} introuvable`, `app.css: ${name} not found`));
    return match[1].trim();
  };
  return {
    paper: read("--background"),
    ink: read("--foreground"),
    soft: read("--soft"),
    seal: read("--seal"),
    onSeal: read("--seal-foreground"),
  };
}

async function fontUrl(path) {
  return `data:font/woff2;base64,${(await readFile(require.resolve(path))).toString("base64")}`;
}

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function page(locale) {
  const colors = await lightTokens();
  const [lead, soft] = projectConfig.preview.headline[locale];
  const sans = await fontUrl("@fontsource-variable/geist/files/geist-latin-wght-normal.woff2");
  const mono = await fontUrl("@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2");
  // La marque, tracée comme src/client/design-system/Mark.tsx.
  const mark = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="${colors.ink}" d="M4.97 11.593V7.03A7.03 7.03 0 0 1 19.03 7.03V11.593H16.12V7.03A4.12 4.12 0 0 0 7.88 7.03V11.593Z"/>
    <path fill="${colors.ink}" d="M12 8.962C5.79 8.962 1.036 14.532 1.036 16.481C1.036 18.431 5.79 24 12 24C18.21 24 22.964 18.431 22.964 16.481C22.964 14.532 18.21 8.962 12 8.962Z"/>
    <circle fill="${colors.seal}" cx="12" cy="16.481" r="5.633"/>
    <path fill="${colors.onSeal}" d="M11.635 12.577A1.418 1.418 0 0 1 13.905 13.712V19.25A1.418 1.418 0 0 1 11.068 19.25V17.255A.675 .675 0 0 0 10.282 16.589A1.27 1.27 0 0 1 9.311 14.321Z"/>
  </svg>`;
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8" />
<style>
  @font-face { font-family: "Geist"; src: url(${sans}) format("woff2"); font-weight: 100 900; }
  @font-face { font-family: "Geist Mono"; src: url(${mono}) format("woff2"); font-weight: 100 900; }
  html, body { margin: 0; }
  body {
    position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden;
    background: ${colors.paper}; color: ${colors.ink}; font-family: "Geist", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  /* Le champ de caractères chiffrés de l'accueil, effacé autour du texte. */
  canvas {
    position: absolute; inset: 0;
    mask-image: radial-gradient(ellipse 50% 62% at 50% 50%, transparent 58%, #000 100%);
  }
  main { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; text-align: center; }
  .brand { display: flex; align-items: center; gap: 14px; margin-bottom: 46px; font-size: 30px; font-weight: 560; letter-spacing: -0.02em; }
  .brand svg { width: 54px; height: 54px; }
  h1 { margin: 0; font-size: 80px; line-height: 0.98; letter-spacing: -0.045em; font-weight: 560; }
  h1 span { display: block; }
  h1 .soft { color: ${colors.soft}; }
</style>
</head>
<body>
<canvas width="${WIDTH}" height="${HEIGHT}"></canvas>
<main>
  <p class="brand">${mark}${escapeHtml(projectConfig.name.display)}</p>
  <h1><span>${escapeHtml(lead)}</span><span class="soft">${escapeHtml(soft)}</span></h1>
</main>
</body>
</html>`;
}

/** Remplit le champ comme CipherField.tsx : mêmes cellules, même police, même encre très pâle. */
function drawField(ink) {
  const CELL_W = 13;
  const CELL_H = 24;
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  // Tirage fixe : la même image à chaque rendu, tant que rien d'autre ne change.
  let seed = 0x5eed;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = '500 12px "Geist Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  for (let y = 0; y < canvas.height; y += CELL_H) {
    for (let x = 0; x < canvas.width; x += CELL_W) {
      ctx.globalAlpha = 0.05 + random() * 0.08;
      ctx.fillText(ALPHABET[Math.floor(random() * 64)], x + CELL_W / 2, y + CELL_H / 2);
    }
  }
}

async function draw(browser, locale) {
  const tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await tab.setContent(await page(locale), { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.load('500 12px "Geist Mono"'));
  await tab.evaluate(() => document.fonts.ready);
  const colors = await lightTokens();
  await tab.evaluate(drawField, colors.ink);
  // Le titre ne doit jamais toucher les bords : sinon, raccourcissez-le.
  const widest = await tab.evaluate(() => Math.max(...[...document.querySelectorAll("h1 span, .brand")].map((element) => element.scrollWidth)));
  if (widest > WIDTH - 160) throw new Error(say(`Le titre est trop large (${widest} px) : raccourcissez-le.`, `The headline is too wide (${widest} px): shorten it.`));
  const image = await tab.screenshot({ type: "png" });
  const target = `public${projectConfig.preview.image[locale]}`;
  await writeFile(join(root, target), image);
  console.log(say(`Image écrite : ${target} (${Math.round(image.length / 1000)} ko)`, `Image written: ${target} (${Math.round(image.length / 1000)} kB)`));
}

async function render() {
  const browser = await chromium.launch({ channel: "chrome" }).catch((error) => {
    throw new Error(say("Google Chrome n'a pas pu démarrer : installez-le pour dessiner les images.", "Google Chrome could not start: install it to draw the images."), {
      cause: error,
    });
  });
  try {
    for (const locale of projectConfig.locales) await draw(browser, locale);
  } finally {
    await browser.close();
  }
}

await render();
