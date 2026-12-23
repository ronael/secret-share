// Le contrôle du site en ligne, joué à chaque commit sur un Worker local : Chrome compare
// chaque fichier à la construction, puis crée un secret, l'ouvre, et vérifie qu'un second
// navigateur le trouve déjà ouvert. Un autre secret est effacé avant d'être lu, la page change
// de langue et d'adresse, puis une visite enregistrée en HAR passe le contrôle hors ligne
// (`pnpm live-check --har`). Le tableau
// de bord privé, relié à ce Worker, doit enfin s'ouvrir avec sa passkey, que Chrome simule, et
// avoir compté ces deux secrets. Lancé par la CI (.github/workflows/ci.yml) ; en local,
// `pnpm e2e` demande Google Chrome.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { unstable_startWorker } from "wrangler";
import { GITHUB_API } from "../src/dashboard/protocol.ts";
import { pageTitle, projectConfig, publicPages } from "../src/project/config/index.ts";
import { say } from "./language.mjs";
import { checkHar, checkLiveSite, sendSecret, stage, visitor } from "./live-check.mjs";
import { newPasskeyLink, SETTING } from "./passkey.mjs";

/** Ce que voit un visiteur anglophone quand il efface le secret qu'il a envoyé, puis quand le destinataire l'ouvre. */
const SCREEN = {
  erase: "Erase the secret",
  confirm: "Yes, erase it",
  erased: /^The link no longer works\./,
  withdrawn: /^This secret was withdrawn\./,
};

/** Le bouton qui change la langue de la page. */
const LANGUAGE_BUTTON = { fr: "Français", en: "English" };

/** L'entrée du tableau de bord : la passkey se crée avec un lien, qui ne sert qu'une fois, puis elle seule l'ouvre. */
const DOOR = { create: "Create my passkey", enter: "Open with my passkey", leave: "Sign out", left: /^Session closed\./, linkOver: /^This link has already been used/ };

/** Ce que dit alors le tableau : deux secrets créés, un ouvert, un effacé, et un site que GitHub n'a jamais vu en ligne. */
const BOARD = { today: "Today", created: "2 of 3,000", opened: "1 opened", verdict: /^Not online yet\./ };

/**
 * La page ne prend pas pour un oui un clic trop proche du premier (CONFIRM_AFTER_MS,
 * features/follow/store.ts), et la question finit d'abord de s'ouvrir.
 */
const CONFIRM_PAUSE_MS = 1500;

/** Un écran de téléphone : le bouton pressé est en bas de la page, le titre qui répond tout en haut. */
const PHONE = { width: 390, height: 664 };

/**
 * Dans la page : la descend tout en bas, puis note de combien de pixels elle s'écarte de ce bas
 * tant que le titre est là. Elle raccourcit avec la réponse, et doit suivre sans sauter.
 */
function watchBottom(title) {
  const bottom = () => document.documentElement.scrollHeight - window.innerHeight;
  const look = () => {
    if (!title.isConnected) return;
    window.jump = Math.max(window.jump, Math.round(bottom() - window.scrollY));
    requestAnimationFrame(look);
  };
  window.jump = 0;
  window.scrollTo(0, bottom());
  look();
}

/** Dans la page : attend qu'un élément soit en entier à l'écran, ou refuse au bout de cinq secondes. */
function untilInSight(element, refusal) {
  return new Promise((resolve, reject) => {
    const whole = 0.99;
    new IntersectionObserver(([entry]) => entry.intersectionRatio >= whole && resolve(), { threshold: whole }).observe(element);
    setTimeout(() => reject(new Error(refusal)), 5000);
  });
}

/** Un secret effacé par la personne qui l'a envoyé, sur un téléphone : la page le lui confirme, et le lien le dit au destinataire. */
async function withdrawalProblem(origin) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("effacement", "erasing"), async () => {
      const { link, follow } = await sendSecret(await visitor(browser), origin, "e2e");
      await follow.setViewportSize(PHONE);
      await follow.getByRole("button", { name: SCREEN.erase, exact: true }).click();
      await follow.waitForTimeout(CONFIRM_PAUSE_MS);
      await follow.getByRole("heading", { level: 1 }).evaluate(watchBottom);
      await follow.getByRole("button", { name: SCREEN.confirm, exact: true }).click();
      await follow.getByRole("heading", { name: SCREEN.erased }).evaluate(untilInSight, say("le titre reste hors de l'écran", "the title stays off screen"));
      const jump = await follow.evaluate(() => window.jump);
      if (jump > 1) throw new Error(say(`la page saute de ${jump} px quand la réponse arrive`, `the page jumps ${jump} px when the answer comes`));
      const reader = await visitor(browser);
      await reader.goto(link);
      await reader.getByRole("heading", { name: SCREEN.withdrawn }).waitFor();
    });
  } finally {
    await browser.close();
  }
}

/** L'adresse en français le reste pour un navigateur anglais ; le bouton change la langue, l'adresse et le titre, et le choix tient au rechargement. */
async function switchLanguage(browser, origin) {
  const { fr, en } = projectConfig.pages.home;
  const page = await visitor(browser);
  const settled = async (locale, path) => {
    await page.waitForURL(origin + path);
    await page.waitForFunction(({ lang, title }) => document.documentElement.lang === lang && document.title === title, { lang: locale, title: pageTitle("home", locale) });
    const reference = await page.locator('link[rel="canonical"]').getAttribute("href");
    if (!reference.endsWith(path)) throw new Error(say(`adresse de référence : ${reference}`, `reference address: ${reference}`));
  };
  await page.goto(origin + fr.path);
  await settled("fr", fr.path);
  await page.getByRole("link", { name: LANGUAGE_BUTTON.en }).click();
  await settled("en", en.path);
  await page.reload();
  await settled("en", en.path);
  await page.getByRole("link", { name: LANGUAGE_BUTTON.fr }).click();
  await settled("fr", fr.path);
}

/** Le bouton de langue, sur une page publique. */
async function languageProblem(origin) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("langue de la page", "page language"), () => switchLanguage(browser, origin));
  } finally {
    await browser.close();
  }
}

/** Une visite de chaque page publique, enregistrée comme l'onglet Réseau l'exporte : le contrôle hors ligne doit la trouver conforme. */
async function recordedVisitProblems(origin) {
  const folder = await mkdtemp(join(tmpdir(), "visite-"));
  const har = join(folder, "visite.har");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext({ recordHar: { path: har, content: "embed" } });
    const page = await context.newPage();
    for (const { path } of publicPages()) await page.goto(origin + path, { waitUntil: "networkidle" });
    await context.close();
    const manifest = JSON.parse(await readFile(new URL("../dist/manifest.json", import.meta.url), "utf8"));
    const { problems, checked } = await checkHar(await readFile(har, "utf8"), manifest, origin);
    return checked > 0 ? problems.map((problem) => `HAR : ${problem}`) : [say("HAR : aucun fichier comparé", "HAR: no file compared")];
  } finally {
    await browser.close();
    await rm(folder, { recursive: true, force: true });
  }
}

/** Un port libre : un Worker doit savoir d'avance à quelle adresse on l'appelle. */
function freePort() {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "localhost", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Comme dans .dev.vars.example : le runtime local ne gère pas les juridictions. */
const LOCAL = { DO_JURISDICTION: "none" };

/** Où les Workers de ce parcours se trouvent l'un l'autre, sans voir ceux d'un `pnpm dev` ouvert à côté. */
const registry = await mkdtemp(join(tmpdir(), "workers-"));

async function startWorker(config, vars) {
  const port = await freePort();
  const worker = await unstable_startWorker({
    config,
    // Comme `pnpm dev` (--infer-origin-from-routes=false) : le Worker se sait en local, et
    // ne renvoie pas vers le domaine en HTTPS.
    dev: { server: { hostname: "localhost", port }, origin: { hostname: `localhost:${port}`, secure: false }, inspector: false, persist: false, registry },
    bindings: Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, { type: "plain_text", value }])),
  });
  await worker.ready;
  return worker;
}

/** Donne à la page de quoi garder une passkey : Chrome simule un appareil, qui reconnaît la personne sans rien demander. */
async function addPasskeyKeeper(page) {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}

/** Le tableau s'est ouvert, et il a compté les deux secrets du parcours. */
async function readBoard(page) {
  const today = page.getByRole("region", { name: BOARD.today });
  await today.getByText(BOARD.created, { exact: true }).waitFor();
  await today.getByText(BOARD.opened, { exact: true }).waitFor();
  await page.getByRole("heading", { name: BOARD.verdict }).waitFor();
}

/** Le tableau de bord, à la suite de ces deux secrets : une passkey se crée et l'ouvre, on en sort, elle l'ouvre encore, et rien n'échoue dans sa page. */
async function dashboardProblem(site) {
  const { fragment, setting } = newPasskeyLink();
  const worker = await startWorker("wrangler.dashboard.jsonc", { ...LOCAL, SITE_ORIGIN: site, [SETTING]: setting });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("tableau de bord", "dashboard"), async () => {
      const page = await visitor(browser);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
      // GitHub compte les demandes par adresse, et la CI partage la sienne : il répond ici d'un dépôt jamais mis en ligne.
      await page.route(`${GITHUB_API}/**`, (route) =>
        route.fulfill({ json: route.request().url().includes("/runs") ? { workflow_runs: [] } : [], headers: { "Access-Control-Allow-Origin": "*" } }),
      );
      await addPasskeyKeeper(page);
      const link = new URL(fragment, await worker.url).href;
      await page.goto(link);
      await page.getByRole("button", { name: DOOR.create }).click();
      await readBoard(page);
      await page.getByRole("button", { name: DOOR.leave }).click();
      await page.getByRole("heading", { name: DOOR.left }).waitFor();
      await page.getByRole("button", { name: DOOR.enter }).click();
      await readBoard(page);
      if (errors.length > 0) throw new Error(errors.join(" ; "));
      const late = await visitor(browser);
      await late.goto(link);
      await late.getByRole("button", { name: DOOR.create }).click();
      await late.getByText(DOOR.linkOver).waitFor();
    });
  } finally {
    await browser.close();
    await worker.dispose();
  }
}

const service = await startWorker("wrangler.jsonc", { ...LOCAL, DEV_SKIP_ACCESS: "1" });
let problems;
try {
  const { origin } = await service.url;
  const journeys = [await withdrawalProblem(origin), await languageProblem(origin)].filter((problem) => problem !== null);
  problems = [...(await checkLiveSite(origin)), ...journeys, ...(await recordedVisitProblems(origin))];
  // Si le parcours a échoué, ses comptes ne veulent plus rien dire.
  const board = problems.length === 0 ? await dashboardProblem(origin) : null;
  if (board !== null) problems.push(board);
} finally {
  await service.dispose();
  await rm(registry, { recursive: true, force: true });
}
if (problems.length > 0) {
  console.error(`${say("Parcours en échec :", "Run failed:")}\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  say(
    "Parcours réussi : fichiers conformes, secret ouvert une fois, puis refusé, un autre effacé avant d'être lu, visite enregistrée conforme, et tableau de bord juste, ouvert par sa seule passkey.",
    "Run passed: files match, the secret opened once, then was refused, another was erased before being read, the recorded visit matches, and the dashboard, opened by its passkey alone, counted right.",
  ),
);
