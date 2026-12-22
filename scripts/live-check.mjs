// Contrôle le site en ligne dans un vrai navigateur, le Google Chrome de la machine :
// chaque fichier qu'il reçoit doit avoir l'empreinte de la construction faite ici
// (dist/manifest.json) et exactement les en-têtes de sécurité du code ; puis un secret
// créé s'ouvre, et un second navigateur le trouve déjà ouvert.
//
// Il voit une erreur, une option de Cloudflare qui réécrit les pages ou une attaque
// grossière. Pas un attaquant prudent : celui-là peut reconnaître ce navigateur, ou les
// adresses de GitHub, et ne servir qu'à eux la bonne version (docs/security.fr.md).
//
// Lancé par scripts/deploy.mjs après chaque mise en ligne, chaque jour par
// .github/workflows/integrity.yml sur le dernier déploiement signé, et à chaque commit
// par scripts/e2e.mjs, sur un Worker local. N'importe qui peut aussi le lancer, comme le
// montre la page ; il répond dans la langue du système.
// Usage : node scripts/live-check.mjs [origine], par défaut https://<domaine>.
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { projectConfig } from "../src/project/config/index.ts";
import { HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../src/shared/security-headers.ts";
import { say } from "./language.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * Le code n'envoie jamais ces en-têtes. Ils mènent ailleurs, chargent autre chose, suivent le
 * visiteur ou font partir de son navigateur des rapports vers un autre site.
 */
const UNWANTED_HEADERS = ["refresh", "link", "speculation-rules", "set-cookie", "nel", "report-to", "reporting-endpoints"];

/** Ce que voit un visiteur anglophone. Un changement de ces textes casse scripts/e2e.mjs, donc la CI, avant toute mise en ligne. */
const SCREEN = {
  textLabel: "Secret to send",
  create: "Create the link",
  open: "Open the secret",
  opened: /^Already opened\./,
};

/** Assez pour un site lent ; une étape qui dépasse a échoué. */
const STEP_MS = 30_000;

async function readManifest() {
  return JSON.parse(await readFile(join(root, "dist", "manifest.json"), "utf8"));
}

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

/** En clair, une page se modifie en route : le site ne doit que renvoyer vers `secure`. Null si c'est le cas. */
export async function plainHttpProblem(url, secure) {
  let response;
  try {
    response = await fetch(url, { redirect: "manual" });
  } catch {
    return null; // Rien ne répond en clair : c'est encore mieux.
  }
  const redirected = response.status >= 300 && response.status < 400 && response.headers.get("location") === secure;
  return redirected ? null : say(`${url} : devrait seulement renvoyer vers ${secure}`, `${url}: should only redirect to ${secure}`);
}

/**
 * @typedef {{ status: number, headers: Headers, bytes: () => Promise<Uint8Array> }} Received
 * Renvoie la liste des écarts entre ce qu'un navigateur a reçu et la construction ; vide si
 * chaque fichier a son empreinte et exactement les en-têtes du code : une source ajoutée à la
 * CSP est un écart.
 *
 * @param {(path: string) => Promise<Received>} get  ce que le navigateur reçoit à cette adresse
 * @param {Record<string, string>} manifest
 * @param {boolean} secure
 */
export async function compareToBuild(get, manifest, secure) {
  const everywhere = Object.entries({ ...SECURITY_HEADERS, ...(secure ? HTTPS_ONLY_HEADERS : {}) });
  const wrongHeaders = new Set();
  const problems = [];
  for (const [file, expected] of Object.entries(manifest)) {
    const isPage = file === "/index.html";
    const path = isPage ? "/" : file;
    let response;
    try {
      response = await get(path);
    } catch (error) {
      problems.push(say(`${path} : injoignable (${firstLine(error)})`, `${path}: unreachable (${firstLine(error)})`));
      continue;
    }
    if (response.status !== 200) {
      problems.push(say(`${path} : réponse ${response.status}`, `${path}: status ${response.status}`));
      continue;
    }
    const actual = createHash("sha256")
      .update(await response.bytes())
      .digest("hex");
    if (actual !== expected) problems.push(say(`${path} : contenu différent de la construction`, `${path}: content differs from the build`));

    // Un en-tête faux l'est le plus souvent partout : on le signale une fois.
    for (const [name, value] of isPage ? [...everywhere, ["Cache-Control", PAGE_CACHE_CONTROL]] : everywhere) {
      if (response.headers.get(name) === value || wrongHeaders.has(name)) continue;
      wrongHeaders.add(name);
      problems.push(say(`${path} : en-tête ${name} absent ou différent de celui du code`, `${path}: ${name} header missing or different from the code's`));
    }
    for (const name of UNWANTED_HEADERS) {
      if (!response.headers.has(name) || wrongHeaders.has(name)) continue;
      wrongHeaders.add(name);
      problems.push(say(`${path} : en-tête ${name} ajouté par quelqu'un d'autre que le code`, `${path}: ${name} header added by something other than the code`));
    }
  }
  return problems;
}

/** Le Google Chrome de la machine : rien à télécharger, et le même moteur réseau que les visiteurs. */
async function openChrome() {
  try {
    return await chromium.launch({ channel: "chrome" });
  } catch (error) {
    throw new Error(
      say(`Google Chrome n'a pas pu démarrer : installez-le pour lancer ce contrôle (${firstLine(error)})`, `Google Chrome could not start: install it to run this check (${firstLine(error)})`),
      { cause: error },
    );
  }
}

/** Chrome sans fenêtre se nomme « HeadlessChrome » : il se présente ici comme celui des visiteurs. */
async function visitorAgent(browser) {
  const probe = await browser.newPage();
  const agent = await probe.evaluate(() => navigator.userAgent);
  await probe.close();
  return agent.replace("HeadlessChrome/", "Chrome/");
}

/** Charge la page d'accueil et rend ce que le navigateur a reçu à chaque adresse, ou le problème qui l'en a empêché. */
async function visit(context, origin) {
  const page = await context.newPage();
  const received = new Map();
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && !received.has(url.pathname)) received.set(url.pathname, response);
  });
  try {
    await page.goto(new URL("/", origin).href, { waitUntil: "networkidle", timeout: STEP_MS });
  } catch (error) {
    return { problem: say(`/ : injoignable (${firstLine(error)})`, `/: unreachable (${firstLine(error)})`) };
  }
  /** @type {(path: string) => Promise<Received>} */
  const get = async (path) => {
    const loaded = received.get(path);
    if (loaded !== undefined) {
      const headers = new Headers();
      for (const { name, value } of await loaded.headersArray()) headers.append(name, value);
      return { status: loaded.status(), headers, bytes: () => loaded.body() };
    }
    // Un fichier que la page n'a pas demandé : le navigateur le demande à son tour.
    const fetched = await page.evaluate(async (address) => {
      const response = await fetch(address, { cache: "no-store" });
      return { status: response.status, headers: [...response.headers], bytes: [...new Uint8Array(await response.arrayBuffer())] };
    }, path);
    return { status: fetched.status, headers: new Headers(fetched.headers), bytes: async () => Uint8Array.from(fetched.bytes) };
  };
  return { get };
}

/** Une étape du parcours ; rend le problème si elle échoue. */
async function stage(name, action) {
  try {
    await action();
    return null;
  } catch (error) {
    return `${name} : ${firstLine(error)}`;
  }
}

/**
 * Le parcours d'un secret, comme deux personnes le feraient : l'une le crée, l'autre l'ouvre,
 * et une troisième, arrivée après, le trouve déjà ouvert. Rend le premier problème, ou null.
 */
export async function roundTrip(browser, origin, userAgent) {
  const visitor = async () => {
    const context = await browser.newContext({ locale: "en-US", userAgent });
    context.setDefaultTimeout(STEP_MS);
    return context.newPage();
  };
  const secret = `live-check ${randomUUID()}`;
  let link = "";
  return (
    (await stage(say("création", "creation"), async () => {
      const sender = await visitor();
      await sender.goto(new URL("/", origin).href);
      await sender.getByLabel(SCREEN.textLabel, { exact: true }).fill(secret);
      await sender.getByRole("button", { name: SCREEN.create, exact: true }).click();
      link = ((await sender.getByText(/#v\d+\./).textContent()) ?? "").trim();
      if (!link.startsWith(`${origin}/#`)) throw new Error(say(`lien inattendu : ${link}`, `unexpected link: ${link}`));
    })) ??
    (await stage(say("ouverture", "opening"), async () => {
      const reader = await visitor();
      await reader.goto(link);
      await reader.getByRole("button", { name: SCREEN.open, exact: true }).click();
      await reader.getByText(secret, { exact: true }).waitFor();
      await reader.waitForLoadState("networkidle");
    })) ??
    (await stage(say("seconde ouverture", "second opening"), async () => {
      const late = await visitor();
      await late.goto(link);
      await late.getByRole("heading", { name: SCREEN.opened }).waitFor();
    }))
  );
}

/**
 * Renvoie la liste des écarts ; vide si le site sert exactement la construction, avec
 * exactement les en-têtes du code, et si un secret s'y ouvre une fois, pas deux.
 *
 * @param {string} origin
 * @param {Promise<Record<string, string>> | Record<string, string>} manifest
 */
export async function checkLiveSite(address = `https://${projectConfig.domain}`, manifest = readManifest()) {
  const { origin } = new URL(address);
  const secure = origin.startsWith("https:");
  const problems = [];
  if (secure) {
    const home = new URL("/", origin).toString();
    const problem = await plainHttpProblem(home.replace(/^https:/, "http:"), home);
    if (problem !== null) problems.push(problem);
  }
  const browser = await openChrome();
  try {
    const userAgent = await visitorAgent(browser);
    const page = await visit(await browser.newContext({ userAgent }), origin);
    if ("problem" in page) return [...problems, page.problem];
    problems.push(...(await compareToBuild(page.get, await manifest, secure)));
    // Le parcours crée un secret : seulement sur la version attendue.
    if (problems.length === 0) {
      const problem = await roundTrip(browser, origin, userAgent);
      if (problem !== null) problems.push(problem);
    }
  } finally {
    await browser.close();
  }
  return problems;
}

if (import.meta.main) {
  const { origin } = new URL(process.argv[2] ?? `https://${projectConfig.domain}`);
  const problems = await checkLiveSite(origin);
  if (problems.length > 0) {
    const intro = say(`Le site ${origin} ne passe pas le contrôle\u00a0:`, `${origin} fails the check:`);
    console.error(`${intro}\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(
    say(
      `Site ${origin} conforme\u00a0: chaque fichier a l'empreinte de la construction, et un secret s'y ouvre une fois.`,
      `${origin} matches: every file carries the build's fingerprint, and a secret opens there once.`,
    ),
  );
}
