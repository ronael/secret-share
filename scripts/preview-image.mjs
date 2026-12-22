// Dessine l'image d'aperçu du lien (public/og.png, 1200 × 630) : ce qu'affiche une
// messagerie ou un réseau quand on y colle l'adresse du site ou celle d'un secret.
// Le titre vient de projectConfig.preview, les couleurs de app.css et la police du
// paquet du site : relancez « pnpm preview-image » après avoir changé l'un d'eux.
// Le Chrome de la machine fait le rendu : rien n'est téléchargé.
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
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

async function page() {
  const colors = await lightTokens();
  const [lead, soft] = projectConfig.preview.headline[projectConfig.fallbackLocale];
  const sans = await fontUrl("@fontsource-variable/geist/files/geist-latin-wght-normal.woff2");
  const mono = await fontUrl("@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2");
  // La marque, tracée comme public/favicon.svg.
  const mark = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="${colors.ink}" d="M12 3C6.72 3 2.7 7.044 .54 10.38C.18 10.936 0 11.468 0 12C0 12.532 .18 13.064 .54 13.62C2.7 16.956 6.72 21 12 21C17.28 21 21.3 16.956 23.46 13.62C23.82 13.064 24 12.532 24 12C24 11.468 23.82 10.936 23.46 10.38C21.3 7.044 17.28 3 12 3Z"/>
    <circle fill="${colors.seal}" cx="12" cy="12" r="6.6"/>
    <path fill="${colors.onSeal}" d="M11.595 7.665A1.575 1.575 0 0 1 14.115 8.925V15.075A1.575 1.575 0 0 1 10.965 15.075V12.859A0.75 0.75 0 0 0 10.092 12.12A1.41 1.41 0 0 1 9.014 9.601Z"/>
  </svg>`;
  return `<!doctype html>
<html lang="${projectConfig.fallbackLocale}">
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

async function render() {
  const browser = await chromium.launch({ channel: "chrome" }).catch((error) => {
    throw new Error(say("Google Chrome n'a pas pu démarrer : installez-le pour dessiner l'image.", "Google Chrome could not start: install it to draw the image."), {
      cause: error,
    });
  });
  try {
    const tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await tab.setContent(await page(), { waitUntil: "load" });
    await tab.evaluate(() => document.fonts.load('500 12px "Geist Mono"'));
    await tab.evaluate(() => document.fonts.ready);
    const colors = await lightTokens();
    await tab.evaluate(drawField, colors.ink);
    // Le titre ne doit jamais toucher les bords : sinon, raccourcissez-le.
    const widest = await tab.evaluate(() => Math.max(...[...document.querySelectorAll("h1 span, .brand")].map((element) => element.scrollWidth)));
    if (widest > WIDTH - 160) throw new Error(say(`Le titre est trop large (${widest} px) : raccourcissez-le.`, `The headline is too wide (${widest} px): shorten it.`));
    const image = await tab.screenshot({ type: "png" });
    const target = `${root}public${projectConfig.preview.image}`;
    await writeFile(target, image);
    console.log(say(`Image écrite : public${projectConfig.preview.image} (${Math.round(image.length / 1000)} ko)`, `Image written: public${projectConfig.preview.image} (${Math.round(image.length / 1000)} kB)`));
  } finally {
    await browser.close();
  }
}

await render();
