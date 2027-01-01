// Contrôle le site en ligne dans un vrai navigateur, le Google Chrome de la machine :
// chaque fichier qu'il reçoit doit avoir l'empreinte de la construction faite ici
// (dist/manifest.json) et exactement les en-têtes de sécurité du code ; puis un texte et un
// fichier créés s'ouvrent, tels qu'envoyés, et un second navigateur les trouve déjà ouverts.
// Le lien de suivi du texte le dit aussi. Si la création est réservée, il ne crée rien : il
// vérifie seulement que la page où l'on crée ne s'ouvre pas à tout le monde. Ces secrets, il les
// déclare siens : le tableau de bord les compte à part de ceux des visiteurs.
//
// Il voit une erreur, une option de Cloudflare qui réécrit les pages ou une attaque
// grossière. Pas un attaquant prudent : celui-là peut reconnaître ce navigateur, ou les
// adresses de GitHub, et ne servir qu'à eux la bonne version (docs/security.fr.md).
//
// Lancé par scripts/deploy.mjs après chaque mise en ligne, chaque jour par
// .github/workflows/integrity.yml sur le dernier déploiement approuvé, et à chaque commit
// par scripts/e2e.mjs, sur un Worker local. N'importe qui peut aussi le lancer, comme le
// montre la page ; il répond dans la langue du système.
//
// Avec --har, il ne demande rien au site : il lit l'export HAR de l'onglet Réseau d'un
// navigateur ordinaire, après une visite que rien ne distingue d'une autre, et compare ce
// que ce navigateur a reçu à la construction (docs/security.fr.md, « Vérifier sa visite »).
// Usage : node scripts/live-check.mjs [--har export.har] [origine], par défaut https://<domaine>.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { projectConfig, publicPages } from "../src/project/config/index.ts";
import { CHECK_HEADER } from "../src/shared/daily-totals.ts";
import { HTTPS_ONLY_HEADERS, PAGE_CACHE_CONTROL, SECURITY_HEADERS } from "../src/shared/security-headers.ts";
import { commitOf } from "./commit.mjs";
import { say } from "./language.mjs";
import { pageFile, UNKNOWN_PAGE_FILE } from "./pages.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * Le code n'envoie jamais ces en-têtes. Ils mènent ailleurs, chargent autre chose, suivent le
 * visiteur ou font partir de son navigateur des rapports vers un autre site : une règle « pour essayer »
 * (`…-report-only`) n'interdit rien, mais dit chaque visite à l'adresse qu'elle nomme.
 */
const UNWANTED_HEADER = /^(?:refresh|link|speculation-rules|set-cookie|nel|report-to|reporting-endpoints|.+-report-only)$/;

/** Ce que voit un visiteur anglophone. Un changement de ces textes casse scripts/e2e.mjs, donc la CI, avant toute mise en ligne. */
const SCREEN = {
  textLabel: "Secret to send",
  modes: "What you're sending",
  file: "File",
  fileLabel: "File to send",
  create: "Create the link",
  follow: "See if it was opened, or erase it",
  waiting: /^Not opened yet\./,
  open: "Open the secret",
  save: "Save the file",
  opened: /^This link has been used/,
  checkAgain: "Check again",
  wasOpened: /^Your secret was opened\./,
};

/** Assez pour un site lent ; une étape qui dépasse a échoué. */
const STEP_MS = 30_000;

/** Plusieurs blocs chiffrés, dans un seul morceau : le contrôle reste rapide, et pèse peu sur le volume du jour. */
const FILE_BYTES = 200_000;

async function readManifest() {
  return JSON.parse(await readFile(join(root, "dist", "manifest.json"), "utf8"));
}

const firstLine = (error) => String(error?.message ?? error).split("\n")[0];

/** Une adresse qui n'existe pas : le site y répond par une page de la construction, qui s'y exécute comme une autre. */
export const UNKNOWN_ADDRESS = "/no-such-page";

/** Le fichier que sert l'adresse de chaque page. La création réservée reprend celui de l'accueil : son script montre un autre écran. */
const PAGE_FILES = new Map([
  ...publicPages().map(({ path }) => [path, pageFile(path)]),
  [projectConfig.paths.create, pageFile(projectConfig.paths.open)],
  [UNKNOWN_ADDRESS, UNKNOWN_PAGE_FILE],
]);

/** L'adresse où se lit un fichier de la construction : la sienne, sauf pour une page. */
const addressOf = (file) => PAGE_FILES.entries().find(([, served]) => served === file)?.[0] ?? file;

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

const fingerprint = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * Une réponse à comparer. `copied` : le navigateur a repris sa copie, rien n'est venu du site.
 *
 * @typedef {{ status: number, headers: Headers, bytes: () => Promise<Uint8Array>, copied?: boolean }} Received
 */

/** Chrome obéit à cet en-tête à l'arrivée d'un fichier, puis l'omet de la copie qu'il en garde. */
const leftOutOfCopy = (name, { copied, headers }) => copied === true && name === "Clear-Site-Data" && !headers.has(name);

/**
 * De quoi comparer des réponses à la construction, l'une après l'autre. Chaque fichier doit avoir
 * son empreinte et exactement les en-têtes du code : une source ajoutée à la CSP est un écart.
 *
 * @param {Record<string, string>} manifest
 * @param {boolean} secure
 * @returns {(path: string, response: Received) => Promise<string[]>}  les écarts de cette réponse
 */
function comparison(manifest, secure) {
  const everywhere = Object.entries({ ...SECURITY_HEADERS, ...(secure ? HTTPS_ONLY_HEADERS : {}) });
  const wrongHeaders = new Set();
  return async (path, response) => {
    if (response.status !== (path === UNKNOWN_ADDRESS ? 404 : 200)) return [say(`${path} : réponse ${response.status}`, `${path}: status ${response.status}`)];
    const page = PAGE_FILES.get(path);
    const problems = [];
    if (fingerprint(await response.bytes()) !== manifest[page ?? path]) {
      problems.push(say(`${path} : contenu différent de la construction`, `${path}: content differs from the build`));
    }

    // Un en-tête faux l'est le plus souvent partout : on le signale une fois.
    for (const [name, value] of page === undefined ? everywhere : [...everywhere, ["Cache-Control", PAGE_CACHE_CONTROL]]) {
      if (response.headers.get(name) === value || wrongHeaders.has(name) || leftOutOfCopy(name, response)) continue;
      wrongHeaders.add(name);
      problems.push(say(`${path} : en-tête ${name} absent ou différent de celui du code`, `${path}: ${name} header missing or different from the code's`));
    }
    for (const name of response.headers.keys()) {
      if (!UNWANTED_HEADER.test(name) || wrongHeaders.has(name)) continue;
      wrongHeaders.add(name);
      problems.push(say(`${path} : en-tête ${name} ajouté par quelqu'un d'autre que le code`, `${path}: ${name} header added by something other than the code`));
    }
    return problems;
  };
}

/**
 * Renvoie la liste des écarts entre le site et toute la construction ; vide s'il n'y en a aucun.
 *
 * @param {(path: string) => Promise<Received>} get  ce que le navigateur reçoit à cette adresse
 * @param {Record<string, string>} manifest
 * @param {boolean} secure
 */
export async function compareToBuild(get, manifest, secure) {
  const compare = comparison(manifest, secure);
  const problems = [];
  for (const path of Object.keys(manifest).map(addressOf)) {
    let response;
    try {
      response = await get(path);
    } catch (error) {
      problems.push(say(`${path} : injoignable (${firstLine(error)})`, `${path}: unreachable (${firstLine(error)})`));
      continue;
    }
    problems.push(...(await compare(path, response)));
  }
  return problems;
}

/** Ce que la page demande à son site sans que ce soit un fichier de la construction. */
const API_PREFIX = "/api/";

/**
 * Après « # », ou « %23 » quand une application l'a remplacé, le lien d'un secret porte sa clé, son lien
 * de suivi de quoi l'effacer, et les deux liens d'une demande de quoi y répondre ou en lire la réponse :
 * un export qui en contient un ne doit pas circuler. Une page du site montre un lien en exemple, sans son
 * identifiant entier : lui peut circuler.
 */
const PRIVATE_LINK = /(?:#|%23)[vsdr]\d+\.[\w-]{16}/i;

function parseHar(text) {
  try {
    const har = JSON.parse(text);
    return Array.isArray(har?.log?.entries) ? har : null;
  } catch {
    return null;
  }
}

/** Toutes les réponses reçues de `origin`, dans l'ordre : une page chargée deux fois a pu changer entre-temps. */
function harResponses(har, origin) {
  const received = [];
  for (const entry of har.log.entries) {
    const url = URL.parse(entry?.request?.url ?? "");
    // Sans statut, rien n'est arrivé : la demande a été abandonnée, ou bloquée par une extension.
    if (url?.origin === origin && entry.response?.status > 0) received.push([url.pathname, entry]);
  }
  return received;
}

/**
 * Le corps d'une réponse de l'export : en base64 pour un fichier binaire, en texte sinon ; null s'il n'y
 * est pas. Quand Firefox ne l'a pas gardé, il écrit un texte vide.
 */
function harBody(entry) {
  const { status, content } = entry.response;
  if (typeof content?.text !== "string" || content.text === "" || status === 304) return null;
  return content.encoding === "base64" ? new Uint8Array(Buffer.from(content.text, "base64")) : new TextEncoder().encode(content.text);
}

function harHeaders(entry) {
  const headers = new Headers();
  for (const { name, value } of entry.response.headers ?? []) {
    // Les pseudo-en-têtes de HTTP/2 (« :status ») n'en sont pas ; un export peut joindre deux en-têtes de même nom d'un saut de ligne.
    if (typeof name !== "string" || name.startsWith(":")) continue;
    for (const part of String(value).split("\n")) headers.append(name, part);
  }
  return headers;
}

const isOk = (entry) => entry.response.status >= 200 && entry.response.status < 300;

/**
 * Quelque chose est venu du site : le navigateur n'a pas seulement repris sa copie. Chrome en écrit la
 * taille dans `_transferSize`, Firefox dans `bodySize`.
 */
function hasArrived({ response }) {
  const { status, bodySize, _transferSize: transferred = bodySize } = response;
  return status !== 304 && transferred > 0;
}

/** Le navigateur sait afficher cette réponse, donc exécuter ce qu'elle contient. */
const isPage = (entry) => /html|xml/i.test(entry.response.content?.mimeType ?? harHeaders(entry).get("Content-Type") ?? "");

/**
 * Ce qu'il faut faire d'une réponse : la comparer à la construction, dire que l'export n'en garde pas le
 * contenu, dire qu'elle n'en vient pas, ou rien. Une page en erreur compte aussi, car un navigateur
 * l'affiche et l'exécute comme une autre.
 *
 * @param {ReadonlySet<string>} seen  les adresses déjà comparées
 * @returns {"compare" | "missing" | "foreign" | null}
 */
function verdictOn(path, entry, manifest, seen) {
  const body = harBody(entry);
  if ((PAGE_FILES.get(path) ?? path) in manifest) {
    if (body !== null) return "compare";
    // Une page reprend souvent les polices de la précédente : c'est la copie qu'on a déjà comparée.
    return seen.has(path) && !hasArrived(entry) ? null : "missing";
  }
  // L'API répond par des données, jamais par une page.
  if (path.startsWith(API_PREFIX)) return isPage(entry) ? "foreign" : null;
  if (isOk(entry)) return "foreign";
  if (body === null) return entry.response.content?.size > 0 ? "missing" : null;
  // À une adresse inconnue, le site répond par une page de la construction.
  return fingerprint(body) === manifest[UNKNOWN_PAGE_FILE] ? null : "foreign";
}

/** Trie ce que le navigateur a reçu : les réponses à comparer à la construction, et les problèmes. */
function sortReceived(received, manifest) {
  const compared = [];
  const seen = new Set();
  const problems = [];
  for (const [path, entry] of received) {
    const verdict = verdictOn(path, entry, manifest, seen);
    if (verdict === "compare") {
      compared.push([path, entry]);
      seen.add(path);
    } else if (verdict === "missing") {
      problems.push(
        say(
          `${path} : contenu absent de l'export ; refaites la visite dans une fenêtre de navigation privée`,
          `${path}: content missing from the export; visit again in a private window`,
        ),
      );
    } else if (verdict === "foreign") {
      problems.push(say(`${path} : reçu, mais absent de la construction`, `${path}: received, but not part of the build`));
    }
  }
  return { compared, seen, problems };
}

/**
 * Compare un export HAR à la construction, sans rien demander au site. Les fichiers que la
 * page n'a pas chargés n'ont pas tourné : seuls ceux qu'elle a reçus comptent, chaque fois
 * qu'elle les a reçus, et tout fichier reçu doit être de la construction.
 *
 * @param {string} text  le contenu de l'export
 * @param {Record<string, string>} manifest
 * @param {string} origin
 * @returns {Promise<{ problems: string[], checked: number }>}
 */
export async function checkHar(text, manifest, origin) {
  const har = parseHar(text);
  if (har === null) return { problems: [say("ce fichier n'est pas un export HAR", "this file is not a HAR export")], checked: 0 };
  const problems = [];
  if (PRIVATE_LINK.test(text)) {
    problems.push(
      say(
        "l'export contient un lien de secret, de suivi ou de demande : effacez ce fichier, et refaites l'export depuis la page d'accueil",
        "the export contains a secret, status or request link: delete this file, and export again from the home page",
      ),
    );
  }
  const received = harResponses(har, origin);
  if (!received.some(([path]) => PAGE_FILES.has(path))) {
    problems.push(say(`aucune page de ${origin} dans l'export : ouvrez l'onglet Réseau avant de saisir l'adresse`, `no page from ${origin} in the export: open the Network tab before typing the address`));
    return { problems, checked: 0 };
  }
  const sorted = sortReceived(received, manifest);
  problems.push(...sorted.problems);
  const compare = comparison(manifest, origin.startsWith("https:"));
  for (const [path, entry] of sorted.compared) {
    problems.push(...(await compare(path, { status: entry.response.status, headers: harHeaders(entry), bytes: async () => harBody(entry), copied: !hasArrived(entry) })));
  }
  return { problems: [...new Set(problems)], checked: sorted.seen.size };
}

/** Le Google Chrome de la machine : rien à télécharger, et le même moteur réseau que les visiteurs. */
export async function openChrome(args) {
  try {
    return await chromium.launch({ channel: "chrome", args });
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
    // Un fichier que la page n'a pas demandé : le navigateur le demande à son tour. Sa réponse se lit
    // du dehors, comme les autres : Chrome cache à la page certains en-têtes, dont « Clear-Site-Data ».
    // Le « ? » ne change rien pour le site ; sans lui, Playwright ne montrerait pas /favicon.ico.
    if (!received.has(path)) {
      await page.evaluate(async (address) => {
        const answer = await fetch(address, { cache: "no-store" });
        await answer.arrayBuffer();
      }, `${path}?`);
    }
    const response = received.get(path);
    const headers = new Headers();
    for (const { name, value } of await response.headersArray()) headers.append(name, value);
    return { status: response.status(), headers, bytes: () => response.body() };
  };
  return { get };
}

/** La page d'une personne anglophone qui n'est jamais venue. */
export async function visitor(browser, userAgent) {
  const context = await browser.newContext({ locale: "en-US", ...(userAgent === undefined ? {} : { userAgent }) });
  context.setDefaultTimeout(STEP_MS);
  return context.newPage();
}

/** Où se crée un secret : l'accueil, ou sa propre page quand la création est réservée. */
export function creationPage(origin) {
  const { creation, paths } = projectConfig;
  return new URL(creation === "private" ? paths.create : paths.open, origin).href;
}

/**
 * Le problème que rend une création refusée parce que la journée du service est pleine, ou que Cloudflare n'a plus de
 * requêtes à donner. Le site sert alors ce qu'il doit, et n'importe qui peut le mettre dans cet état : une mise en ligne
 * ne doit pas s'en défaire, ou personne ne pourrait plus rien corriger tant qu'il dure (scripts/deploy.mjs).
 */
export const FULL_DAY = say(
  "le site refuse toute création pour l'instant : trop de secrets ou de requêtes aujourd'hui. Les secrets de test n'ont pas été essayés",
  "the site refuses every creation for now: too many secrets or requests today. The test secrets were not tried",
);

/** Vrai si cette réponse refuse une création sans que le service ait échoué : une panne, elle, ne dit pas quand revenir. */
function isRefusedForToday(response) {
  if (!new URL(response.url()).pathname.startsWith("/api/new/")) return false;
  return response.status() === 429 || (response.status() === 503 && response.headers()["retry-after"] !== undefined);
}

/**
 * Ce que cette page va créer se comptera comme un essai, pas comme le secret d'un visiteur. À dire une
 * fois la page reçue, jamais avant : un site piégé reconnaîtrait ce navigateur dès son arrivée.
 */
export const declareCheck = (page) => page.setExtraHTTPHeaders({ [CHECK_HEADER]: "1" });

/** Crée le lien depuis cette page, où `fill` met le secret, et le rend. */
async function createLink(sender, origin, fill) {
  let refused = false;
  sender.on("response", (response) => {
    refused ||= isRefusedForToday(response);
  });
  await sender.goto(creationPage(origin));
  await declareCheck(sender);
  await fill();
  await sender.getByRole("button", { name: SCREEN.create, exact: true }).click();
  const shown = await sender.getByText(/#v\d+\./).textContent().catch((error) => {
    throw refused ? new Error(FULL_DAY) : error;
  });
  const link = (shown ?? "").trim();
  if (!link.startsWith(`${origin}/#`)) throw new Error(say(`lien inattendu : ${link}`, `unexpected link: ${link}`));
  return link;
}

/** Crée un secret, un texte ; rend son lien, et la page de suivi qui s'ouvre à côté. */
export async function sendSecret(sender, origin, secret) {
  const link = await createLink(sender, origin, () => sender.getByLabel(SCREEN.textLabel, { exact: true }).fill(secret));
  const opening = sender.waitForEvent("popup");
  await sender.getByRole("link", { name: SCREEN.follow }).click();
  const follow = await opening;
  await follow.getByRole("heading", { name: SCREEN.waiting }).waitFor();
  return { link, follow };
}

/** De même pour un fichier, fait de ces octets ; rend seulement son lien. */
function sendFile(sender, origin, bytes) {
  return createLink(sender, origin, async () => {
    await sender.getByRole("group", { name: SCREEN.modes }).getByText(SCREEN.file, { exact: true }).click();
    await sender.getByLabel(SCREEN.fileLabel).setInputFiles({ name: "live-check.bin", mimeType: "application/octet-stream", buffer: bytes });
  });
}

/** Ouvre le secret d'un lien ; rend la page où il va s'afficher. */
async function openLink(browser, userAgent, link) {
  const reader = await visitor(browser, userAgent);
  await reader.goto(link);
  await reader.getByRole("button", { name: SCREEN.open, exact: true }).click();
  return reader;
}

/** Quelqu'un arrive après : le lien a déjà servi. */
async function arriveLate(browser, userAgent, link) {
  const late = await visitor(browser, userAgent);
  await late.goto(link);
  await late.getByRole("heading", { name: SCREEN.opened }).waitFor();
}

/** Une étape du parcours ; rend le problème si elle échoue. */
export async function stage(name, action) {
  try {
    await action();
    return null;
  } catch (error) {
    return error.message === FULL_DAY ? FULL_DAY : `${name} : ${firstLine(error)}`;
  }
}

/**
 * Le parcours d'un texte, comme deux personnes le feraient : l'une le crée, l'autre l'ouvre,
 * une troisième, arrivée après, le trouve déjà ouvert, et la première l'apprend par le lien
 * de suivi. Rend le premier problème, ou null.
 */
async function textTrip(browser, origin, userAgent) {
  const text = `live-check ${randomUUID()}`;
  let sent;
  return (
    (await stage(say("création d'un texte", "creating a text"), async () => {
      sent = await sendSecret(await visitor(browser, userAgent), origin, text);
    })) ??
    (await stage(say("ouverture du texte", "opening the text"), async () => {
      const reader = await openLink(browser, userAgent, sent.link);
      await reader.getByText(text, { exact: true }).waitFor();
      await reader.waitForLoadState("networkidle");
    })) ??
    (await stage(say("seconde ouverture du texte", "opening the text again"), () => arriveLate(browser, userAgent, sent.link))) ??
    (await stage(say("suivi du texte", "status of the text"), async () => {
      await sent.follow.getByRole("button", { name: SCREEN.checkAgain, exact: true }).click();
      await sent.follow.getByRole("heading", { name: SCREEN.wasOpened }).waitFor();
    }))
  );
}

/** Le parcours d'un fichier : celui qui l'ouvre doit enregistrer les octets envoyés, et le lien ne plus servir. */
async function fileTrip(browser, origin, userAgent) {
  const bytes = randomBytes(FILE_BYTES);
  let link;
  return (
    (await stage(say("création d'un fichier", "creating a file"), async () => {
      link = await sendFile(await visitor(browser, userAgent), origin, bytes);
    })) ??
    (await stage(say("ouverture du fichier", "opening the file"), async () => {
      const reader = await openLink(browser, userAgent, link);
      const [download] = await Promise.all([reader.waitForEvent("download"), reader.getByRole("button", { name: SCREEN.save }).click()]);
      const received = await readFile(await download.path());
      if (!received.equals(bytes)) throw new Error(say("les octets reçus ne sont pas ceux envoyés", "the bytes received are not the bytes sent"));
      await reader.waitForLoadState("networkidle");
    })) ??
    (await stage(say("seconde ouverture du fichier", "opening the file again"), () => arriveLate(browser, userAgent, link)))
  );
}

/**
 * Les deux parcours. Un fichier part en morceaux et se télécharge à part : il peut casser quand les
 * textes passent encore. Chacun se joue donc même si l'autre échoue, et rend au plus un problème,
 * qui dit lequel des deux ne passe plus.
 */
export async function roundTrip(browser, origin, userAgent) {
  const problems = [await textTrip(browser, origin, userAgent), await fileTrip(browser, origin, userAgent)];
  return [...new Set(problems.filter((problem) => problem !== null))];
}

/** En ligne, une création réservée n'admet pas ce contrôle, qui n'a pas de compte ; en local, elle le laisse passer. */
const isClosed = (origin) => projectConfig.creation === "private" && origin.startsWith("https:");

/**
 * La page où l'on crée doit refuser qui n'est pas admis. Cloudflare Access renvoie vers sa page de
 * connexion, à une autre adresse, que la CSP interdit de lire : la demande échoue. Le Worker, lui, refuse.
 *
 * @param {(path: string) => Promise<Received>} get  ce que le navigateur reçoit à cette adresse
 */
export async function openDoorProblems(get) {
  const { create } = projectConfig.paths;
  const answer = await get(create).catch(() => null);
  return answer?.status === 200 ? [say(`${create} : ouverte à tout le monde, alors que la création est réservée`, `${create}: open to everyone, although creation is restricted`)] : [];
}

/**
 * Renvoie la liste des écarts ; vide si le site sert exactement la construction, avec
 * exactement les en-têtes du code, et si un texte et un fichier s'y ouvrent une fois, pas deux
 * (création réservée : si la page où l'on crée est fermée).
 *
 * @param {string} address
 * @param {string | null} ip où joindre le site juste après sa mise en ligne, quand le réseau d'ici
 *   peut encore ignorer son adresse (scripts/new-address.mjs) ; null : où un visiteur le trouve
 */
export async function checkLiveSite(address = `https://${projectConfig.domain}`, ip = null) {
  const { origin, hostname } = new URL(address);
  const secure = origin.startsWith("https:");
  const problems = [];
  if (secure) {
    const home = new URL("/", origin).toString();
    const problem = await plainHttpProblem(home.replace(/^https:/, "http:"), home);
    if (problem !== null) problems.push(problem);
  }
  const browser = await openChrome(ip === null ? [] : [`--host-resolver-rules=MAP ${hostname} ${ip}`]);
  try {
    const userAgent = await visitorAgent(browser);
    const page = await visit(await browser.newContext({ userAgent }), origin);
    if ("problem" in page) return [...problems, page.problem];
    problems.push(...(await compareToBuild(page.get, await readManifest(), secure)));
    // Les parcours créent des secrets : seulement sur la version attendue.
    if (problems.length === 0) problems.push(...(isClosed(origin) ? await openDoorProblems(page.get) : await roundTrip(browser, origin, userAgent)));
  } finally {
    await browser.close();
  }
  return problems;
}

/**
 * Ce qui empêche de comparer au site la construction de `directory` ; null si rien. La page affiche
 * son commit : une archive ZIP ne le connaît pas, et git refuse parfois de lire un dossier qui
 * appartient à quelqu'un d'autre. Le site n'y est alors pour rien.
 */
export function buildProblem(directory = root) {
  if (commitOf(directory) !== null) return null;
  return say(
    "Votre construction ne connaît pas son commit, que la page affiche\u00a0: elle diffère forcément du site. Repartez d'un clone du dépôt, où « git rev-parse HEAD » répond.",
    "Your build does not know its commit, which the page shows: it necessarily differs from the site. Start again from a clone of the repository, where `git rev-parse HEAD` answers.",
  );
}

/** Dit ce qui ne va pas, et finit en échec. */
function fail(intro, problems) {
  console.error(`${intro}\n  ${problems.join("\n  ")}`);
  const problem = buildProblem();
  if (problem !== null) console.error(problem);
  process.exit(1);
}

/** Le contrôle hors ligne d'un export HAR : rien n'est demandé au site. */
async function checkHarFile(file, address) {
  const { origin } = new URL(address);
  // pnpm lance le script à la racine du dépôt : le chemin donné part d'où la commande a été tapée.
  const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
  const { problems, checked } = await checkHar(await readFile(path, "utf8"), await readManifest(), origin);
  if (problems.length > 0) {
    fail(say(`L'export ${file} ne passe pas le contrôle\u00a0:`, `${file} fails the check:`), problems);
  }
  console.log(
    say(
      // Chrome et Edge en retirent les cookies : l'un d'eux serait passé ici sans être vu.
      `Export conforme\u00a0: les ${checked}\u00a0fichiers que ce navigateur a reçus de ${origin} ont l'empreinte de la construction et les en-têtes du code. Un cookie ne s'y verrait que dans un export «\u00a0avec données sensibles\u00a0» (docs/security.fr.md).`,
      `The export matches: the ${checked} files this browser received from ${origin} carry the build's fingerprint and the code's headers. A cookie would only show in an export "with sensitive data" (docs/security.md).`,
    ),
  );
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const harAt = args.indexOf("--har");
  if (harAt !== -1) {
    const file = args[harAt + 1];
    if (file === undefined || file.startsWith("--")) {
      console.error(say("Usage\u00a0: pnpm live-check --har export.har [origine]", "Usage: pnpm live-check --har export.har [origin]"));
      process.exit(2);
    }
    const rest = args.filter((_, index) => index !== harAt && index !== harAt + 1);
    await checkHarFile(file, rest[0] ?? `https://${projectConfig.domain}`);
    process.exit(0);
  }
  const { origin } = new URL(args[0] ?? `https://${projectConfig.domain}`);
  const problems = await checkLiveSite(origin);
  if (problems.length > 0) {
    fail(say(`Le site ${origin} ne passe pas le contrôle\u00a0:`, `${origin} fails the check:`), problems);
  }
  const tried = isClosed(origin)
    ? say("la page où l'on crée est fermée à qui n'est pas admis", "the page for creating secrets is closed to anyone not admitted")
    : say("deux secrets de test, un texte et un fichier, s'y ouvrent une fois", "two test secrets, a text and a file, open there once");
  console.log(
    say(
      `Site ${origin} conforme\u00a0: chaque fichier servi a l'empreinte de la construction, et ${tried}.`,
      `${origin} matches: every file served carries the build's fingerprint, and ${tried}.`,
    ),
  );
}
