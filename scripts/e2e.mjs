// Le contrôle du site en ligne, joué à chaque commit sur un Worker local : Chrome compare
// chaque fichier à la construction, puis crée un texte et un fichier, les ouvre, et vérifie
// qu'un second navigateur les trouve déjà ouverts. Un autre secret est effacé avant d'être lu,
// les pages publiques se lisent sans JavaScript et ne montrent rien avant leur script, puis une
// visite enregistrée en HAR passe le contrôle hors ligne (`pnpm live-check --har`). Le tableau
// de bord privé, relié à ce Worker, doit ensuite s'ouvrir avec sa passkey, que Chrome simule, et
// avoir compté ces trois secrets. Trois fichiers envoyés par un seul lien doivent arriver tels
// quels, dans une archive. Quelqu'un répond à une demande de secret, et la personne qui l'a
// faite lit la réponse en revenant par le lien envoyé, avec une passkey. Enfin, au clavier seul,
// un refus se redit à chaque essai, et le focus ne se perd pas. Lancé par la CI
// (.github/workflows/ci.yml) ; en local, `pnpm e2e` demande Google Chrome.
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { DASHBOARD_HEADERS } from "../src/dashboard/headers.ts";
import { GITHUB_API } from "../src/dashboard/protocol.ts";
import { isPublished, pageTitle, projectConfig, publicPages } from "../src/project/config/index.ts";
import { readZip } from "../test/node/support/zip-reader.ts";
import { say } from "./language.mjs";
import { checkHar, checkLiveSite, creationPage, sendSecret, stage, UNKNOWN_ADDRESS, visitor } from "./live-check.mjs";
import { LOCAL, registry, startWorker } from "./local-worker.mjs";
import { newPasskeyLink, SETTING } from "./passkey.mjs";

/** Ce que voit un visiteur anglophone quand il efface le secret qu'il a envoyé, puis quand le destinataire l'ouvre. */
const SCREEN = {
  erase: "Erase the secret",
  confirm: "Yes, erase it",
  erased: /^The link no longer works\./,
  withdrawn: /^This secret was withdrawn/,
};

/** Ce que dit l'accueil sans JavaScript, le bouton qui change sa langue, et ce que répond le script à un lien abîmé ou à une adresse inconnue. */
const NEEDS_SCRIPT = { fr: "Cette page a besoin de JavaScript.", en: "This page needs JavaScript." };
const LANGUAGE_BUTTON = { fr: "Français", en: "English" };
const DAMAGED = { link: "/#v1.abime", title: /^This link is damaged\./ };
const NOWHERE = /^This link leads nowhere\./;

/** L'entrée du tableau de bord : la passkey se crée avec un lien, qui ne sert qu'une fois, puis elle seule l'ouvre. */
const DOOR = { create: "Create my passkey", enter: "Open with my passkey", leave: "Sign out", left: /^Session closed\./, linkOver: /^This link has already been used/ };
/** Le lien vers le tableau, sur la page que Cloudflare y sert aux adresses inconnues. */
const WAY_BACK = "Open the dashboard";

/** Ce que dit alors le tableau : trois secrets créés, deux ouverts, un effacé, aucune erreur, et un site que GitHub n'a jamais vu en ligne. */
const BOARD = { today: "Today", created: `3 of ${projectConfig.limits.daily.creations.toLocaleString("en-US")}`, opened: "2 opened", errors: /^No errors today/, verdict: /^Not online yet\./ };

/** Ce que voit un visiteur anglophone quand il envoie des fichiers ensemble, puis quand le destinataire les reçoit. */
const FILES = {
  modes: "What you're sending",
  mode: "File",
  input: "File to send",
  remove: "Remove notes.txt",
  archive: "3 files.zip",
  create: "Create the link",
  open: "Open the secret",
  save: "Save the file",
};

/** Ce que voient, en anglais, la personne qui demande un secret, celle qui lui répond, et une troisième, arrivée après. */
const REQUEST = {
  create: "Create the request",
  addPasskey: "Add",
  added: "Added",
  write: "Secret to send",
  send: "Send the secret",
  sent: /^Your answer was sent\./,
  asking: "Is this your request?",
  own: "Open with my passkey",
  waiting: /^No answer yet\./,
  arrived: /^The answer is here\./,
  open: "Open the secret",
  answered: /^This link has been used to send an answer/,
};

/** Ce que suit, sans souris, un visiteur anglophone à qui l'on refuse la création, qui y renonce, ou qui revient sur l'onglet de sa demande. */
const KEYBOARD = {
  write: "Secret to send",
  create: "Create the link",
  modes: "What you're sending",
  mode: "File",
  input: "File to send",
  cancel: "Cancel",
  request: "Create the request",
  ready: "The request is ready to send.",
  copy: "Copy the link",
  copied: "Link to send copied.",
  choose: "Choose",
  passphrase: "Your passphrase",
  waiting: /^No answer yet\./,
};

/**
 * La page ne prend pas pour un oui un clic trop proche du premier (CONFIRM_AFTER_MS,
 * src/client/core/watch.ts), et la question finit d'abord de s'ouvrir.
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

/** Dans la page : compte les refus à mesure qu'ils y arrivent. Un texte déjà là, un lecteur d'écran ne le redit pas. */
function countRefusals() {
  const refusals = (node) => (node instanceof Element && (node.matches("[role=alert]") || node.querySelector("[role=alert]") !== null) ? 1 : 0);
  window.refusals = 0;
  new MutationObserver((records) => {
    for (const node of records.flatMap(({ addedNodes }) => [...addedNodes])) window.refusals += refusals(node);
  }).observe(document.body, { childList: true, subtree: true });
}

/** Sans souris, et sans voir l'écran, on ne suit la page que par le focus et par ce qu'elle annonce. */
async function keyboardProblem(origin) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("au clavier", "with the keyboard"), async () => {
      const page = await visitor(browser);
      const button = (name) => page.getByRole("button", { name, exact: true });
      const focused = (target) => target.and(target.page().locator(":focus")).waitFor();
      const write = page.getByLabel(KEYBOARD.write, { exact: true });
      const { creation, paths } = projectConfig;
      await page.goto(new URL(creation === "private" ? paths.create : paths.open, origin).href);
      // Le même oubli, deux fois : chacun ramène dans le champ.
      for (let time = 0; time < 2; time++) {
        await button(KEYBOARD.create).press("Enter");
        await focused(write);
      }
      // La même panne, deux fois : chacune se dit.
      await write.fill("e2e");
      await page.route("**/api/**", (route) => route.abort());
      await page.evaluate(countRefusals);
      for (const times of [1, 2]) {
        await button(KEYBOARD.create).press("Enter");
        await page.waitForFunction((expected) => window.refusals === expected, times);
      }
      // « Annuler » s'en va avec l'envoi : le focus revient au bouton qui l'avait lancé.
      await page.unroute("**/api/**");
      await page.route("**/api/**", () => undefined);
      await page.getByRole("group", { name: KEYBOARD.modes }).getByText(KEYBOARD.mode, { exact: true }).click();
      await page.getByLabel(KEYBOARD.input).setInputFiles({ name: "e2e.bin", mimeType: "application/octet-stream", buffer: randomBytes(1000) });
      await button(KEYBOARD.create).press("Enter");
      await button(KEYBOARD.cancel).press("Enter");
      await focused(button(KEYBOARD.create));

      if (!isPublished("request")) return;
      // Partie envoyer le lien de sa demande, la personne retrouve l'onglet sous un autre titre : elle écrit toujours au même endroit.
      const asker = await visitor(browser);
      await asker.context().grantPermissions(["clipboard-write"], { origin });
      await asker.goto(new URL(projectConfig.pages.request.en.path, origin).href);
      await asker.getByRole("button", { name: KEYBOARD.request, exact: true }).press("Enter");
      // Le nouveau titre n'arrive qu'une fois l'ancien effacé, et prend le focus pour s'annoncer : personne n'écrit si vite, sauf ce parcours.
      await focused(asker.getByRole("heading", { name: KEYBOARD.ready }));
      await asker.getByRole("button", { name: KEYBOARD.copy, exact: true }).press("Enter");
      // La page change de titre au retour seulement si le lien est parti, donc une fois la copie finie : le presse-papiers prend parfois son temps.
      await asker.getByText(KEYBOARD.copied, { exact: true }).waitFor();
      await asker.getByRole("button", { name: KEYBOARD.choose, exact: true }).press("Enter");
      const passphrase = asker.getByRole("textbox", { name: KEYBOARD.passphrase, exact: true });
      await passphrase.press("a");
      await asker.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await asker.getByRole("heading", { name: KEYBOARD.waiting }).waitFor();
      await asker.keyboard.type("b");
      if ((await passphrase.inputValue()) !== "ab") throw new Error(say("le retour sur l'onglet déplace le focus", "coming back to the tab moves the focus"));
    });
  } finally {
    await browser.close();
  }
}

/** Ce que montre une page dont le script n'arrive pas, au bout de quelques secondes. */
const lateNotice = (page) => page.locator(".late strong").first();

/** La page se lit, dans sa langue, et ne dit pas qu'elle tarde. */
async function reads(page, locale) {
  await page.locator(`html[lang=${locale}]`).getByRole("heading", { level: 1 }).waitFor();
  if (await lateNotice(page).isVisible()) throw new Error(say(`${page.url()} dit qu'elle tarde`, `${page.url()} says it is slow`));
}

/** Sans JavaScript : chaque page publique se lit tout de suite, et l'accueil dit pourquoi on ne peut rien y créer. */
async function readWithoutScript(browser, origin) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  context.setDefaultTimeout(5000);
  const page = await context.newPage();
  for (const { name, locale, path } of publicPages()) {
    await page.goto(origin + path);
    await reads(page, locale);
    if (name === "home") await page.getByRole("heading", { name: NEEDS_SCRIPT[locale] }).waitFor();
  }
}

/**
 * Le script arrive modifié : le navigateur le refuse, d'après l'empreinte que donne la page, et elle
 * finit par dire qu'il manque. Si c'est une extension qui le bloque, la page se lit.
 */
async function readWithScriptRefused(browser, origin) {
  const { path } = projectConfig.pages.home.fr;
  const page = await visitor(browser);
  await page.route("**/assets/app-*.js", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: `${await response.text()}\n` });
  });
  await page.goto(origin + path);
  if (await lateNotice(page).isVisible()) throw new Error(say("la page dit trop tôt qu'elle tarde", "the page says too early that it is slow"));
  // Sans attendre ces quelques secondes.
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
  await lateNotice(page).waitFor();
  // Comme ces extensions le font : elles mettent à la place de <noscript> ce qu'il contient.
  await page.locator(".before-script > noscript").evaluate((element) => {
    const content = document.createElement("span");
    content.className = "no-script";
    element.replaceWith(content);
  });
  await reads(page, "fr");
}

/** Dans la page : l'heure, deux images plus tard. Elles attendent la feuille de style, donc le navigateur a peint tout ce qui se voyait. */
function afterTwoFrames() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

/**
 * Avec JavaScript, rien de ce contenu ne se voit, même un instant : un lien de secret s'ouvre à
 * l'adresse de l'accueil. Le script est retenu, et le premier texte peint doit venir après lui.
 */
async function hideUntilScript(browser, origin, address, answer) {
  const page = await visitor(browser);
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/assets/app-*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(origin + address, { waitUntil: "commit" });
  await page.locator("#app h1").waitFor({ state: "attached" });
  const releasedAt = await page.evaluate(afterTwoFrames);
  release();
  await page.getByRole("heading", { level: 1, name: answer }).waitFor();
  const painted = await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint")[0]?.startTime);
  if ((await painted.jsonValue()) < releasedAt) throw new Error(say(`${address} se montre avant son script`, `${address} shows before its script`));
  return page;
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

/** Le tableau court de l'accueil mène à la comparaison entière, qui pose plus de questions. */
async function openComparison(browser, origin) {
  if (!isPublished("compare")) return;
  const { home, compare } = projectConfig.pages;
  const page = await visitor(browser);
  const questions = page.getByRole("table").getByRole("rowheader");
  await page.goto(origin + home.fr.path);
  await questions.first().waitFor();
  const few = await questions.count();
  await page.locator(`main a[href="${compare.fr.path}"]`).click();
  await page.waitForURL(origin + compare.fr.path);
  await questions.nth(few).waitFor();
}

/** Dans la page : dit si quelque chose y bouge, en la regardant une seconde après avoir attendu `delay` millisecondes. */
async function movesAfter(delay) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await wait(delay);
  const draw = () => [...document.querySelectorAll("canvas")].map((canvas) => canvas.toDataURL()).join();
  const before = draw();
  let changes = 0;
  const observer = new MutationObserver((records) => (changes += records.length));
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  await wait(1000);
  observer.disconnect();
  return changes > 0 || draw() !== before;
}

/**
 * Ce qui bouge tout seul à côté d'un texte gêne sa lecture : passé cinq secondes, l'accueil se pose
 * (WCAG 2.2.2). La fenêtre montre toute la page : chaque petite scène se joue dès l'arrivée.
 */
async function settlesDown(browser, origin) {
  const page = await visitor(browser);
  await page.setViewportSize({ width: 1280, height: 9000 });
  await page.goto(origin + projectConfig.pages.home.en.path);
  if (!(await page.evaluate(movesAfter, 0))) throw new Error(say("rien ne bouge à l'arrivée : ce contrôle ne voit plus rien", "nothing moves on arrival: this check no longer sees anything"));
  if (await page.evaluate(movesAfter, 5000)) throw new Error(say("l'accueil bouge encore après cinq secondes", "the home page still moves after five seconds"));
}

/** Les pages publiques, avec et sans leur script. */
async function publicPagesProblem(origin) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return (
      (await stage(say("pages sans JavaScript", "pages without JavaScript"), () => readWithoutScript(browser, origin))) ??
      (await stage(say("script refusé", "refused script"), () => readWithScriptRefused(browser, origin))) ??
      (await stage(say("arrivée sur la page", "arriving on the page"), async () => {
        await hideUntilScript(browser, origin, projectConfig.paths.open, /./);
        await hideUntilScript(browser, origin, UNKNOWN_ADDRESS, NOWHERE);
        const page = await hideUntilScript(browser, origin, DAMAGED.link, DAMAGED.title);
        // Un téléphone partage l'adresse de référence : celle de l'accueil n'a rien à faire sur un secret.
        if ((await page.locator('link[rel="canonical"]').count()) > 0) throw new Error(say("un lien de secret garde l'adresse de l'accueil", "a secret link keeps the home address"));
      })) ??
      (await stage(say("langue de la page", "page language"), () => switchLanguage(browser, origin))) ??
      (await stage(say("comparaison", "comparison"), () => openComparison(browser, origin))) ??
      (await stage(say("page au repos", "page at rest"), () => settlesDown(browser, origin)))
    );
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

/** Donne à la page de quoi garder une passkey : Chrome simule un appareil, qui reconnaît la personne sans rien demander. */
async function addPasskeyKeeper(page) {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}

/** Le tableau s'est ouvert, et il a compté les trois secrets du parcours, sans une erreur. */
async function readBoard(page) {
  const today = page.getByRole("region", { name: BOARD.today });
  await today.getByText(BOARD.created, { exact: true }).waitFor();
  await today.getByText(BOARD.opened, { exact: true }).waitFor();
  await page.getByText(BOARD.errors).waitFor();
  await page.getByRole("heading", { name: BOARD.verdict }).waitFor();
}

/**
 * Cloudflare sert le tableau sans son Worker, sauf la page et l'API : chaque appel au Worker entame le
 * quota du jour, que le site partage. Lui répondrait en JSON à ces adresses, et sans page.
 */
async function checkServedWithoutWorker(origin) {
  const [, script = ""] = /<script[^>]* src="([^"]+)"/.exec(await (await fetch(origin)).text()) ?? [];
  const asked = [
    { path: script, method: "GET", status: 200, type: "text/javascript" },
    { path: UNKNOWN_ADDRESS, method: "GET", status: 404, type: "text/html" },
    { path: UNKNOWN_ADDRESS, method: "POST", status: 405, type: null },
  ];
  for (const { path, method, status, type } of asked) {
    const response = await fetch(new URL(path, origin), { method });
    const wrong = Object.entries(DASHBOARD_HEADERS).flatMap(([name, value]) => (response.headers.get(name) === value ? [] : [name]));
    const received = response.headers.get("Content-Type")?.split(";")[0] ?? null;
    if (response.status !== status || received !== type || wrong.length > 0) throw new Error(`${method} ${path} : ${[response.status, received, ...wrong].join(", ")}`);
  }
}

/** Le tableau de bord, à la suite de ces trois secrets : une passkey se crée et l'ouvre, on en sort, elle l'ouvre encore, et rien n'échoue dans sa page. */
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
      const { origin } = await worker.url;
      await checkServedWithoutWorker(origin);
      const link = new URL(fragment, origin).href;
      await page.goto(link);
      await page.getByRole("button", { name: DOOR.create }).click();
      await readBoard(page);
      await page.getByRole("button", { name: DOOR.leave }).click();
      await page.getByRole("heading", { name: DOOR.left }).waitFor();
      await page.getByRole("button", { name: DOOR.enter }).click();
      await readBoard(page);
      if (errors.length > 0) throw new Error(errors.join(" ; "));
      await page.goto(new URL(UNKNOWN_ADDRESS, origin).href);
      await page.getByRole("link", { name: WAY_BACK }).click();
      await readBoard(page);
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

/** Dans la page : retire un fichier de la liste, puis dit si sa ligne se voit encore une fois le cadre refermé, par-dessus les réglages. */
async function staysOverSettings(cross) {
  const row = cross.closest("li");
  row.scrollIntoView({ block: "center" });
  const { left, top, width, height } = row.getBoundingClientRect();
  cross.click();
  // La première image mesure la nouvelle hauteur, la seconde la montre.
  for (let frame = 0; frame < 2; frame++) await new Promise(requestAnimationFrame);
  // Ce qui s'en va est rendu inerte, et `elementsFromPoint` ne trouve rien d'inerte, même visible.
  row.closest("[inert]")?.removeAttribute("inert");
  return document.elementsFromPoint(left + width / 2, top + height / 2).includes(row);
}

/** Des fichiers choisis en deux fois, l'un d'eux retiré : les trois qui restent partent par un seul lien, et arrivent dans une archive. */
async function severalFilesProblem(origin) {
  const { recordBytes, partRecords } = projectConfig.crypto;
  const file = (name, bytes) => ({ name, mimeType: "application/octet-stream", buffer: randomBytes(bytes) });
  // Deux du même nom, dont un trop gros pour partir d'un seul morceau, et un vide.
  const sent = [file("été.bin", recordBytes * partRecords), file("été.bin", 1000), file("vide.txt", 0)];
  const names = ["été.bin", "été (2).bin", "vide.txt"];
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("plusieurs fichiers", "several files"), async () => {
      const sender = await visitor(browser);
      // En mouvement réduit, sur un téléphone, le cadre se referme d'un coup quand il ne reste qu'un fichier.
      await sender.setViewportSize(PHONE);
      await sender.emulateMedia({ reducedMotion: "reduce" });
      await sender.goto(creationPage(origin));
      await sender.getByRole("group", { name: FILES.modes }).getByText(FILES.mode, { exact: true }).click();
      const input = sender.getByLabel(FILES.input);
      await input.setInputFiles([sent[0], file("notes.txt", 10)]);
      if (await sender.getByRole("button", { name: FILES.remove, exact: true }).evaluate(staysOverSettings)) {
        throw new Error(say("le fichier retiré se voit encore, par-dessus les réglages", "the removed file still shows, over the settings"));
      }
      await input.setInputFiles([sent[1], sent[2]]);
      await sender.getByTitle(FILES.archive, { exact: true }).waitFor();
      await sender.getByRole("button", { name: FILES.create, exact: true }).click();
      const link = ((await sender.getByText(/#v\d+\./).textContent()) ?? "").trim();

      const reader = await visitor(browser);
      await reader.goto(link);
      await reader.getByRole("button", { name: FILES.open, exact: true }).click();
      const [download] = await Promise.all([reader.waitForEvent("download"), reader.getByRole("button", { name: FILES.save, exact: true }).click()]);
      if (download.suggestedFilename() !== FILES.archive) throw new Error(say(`archive nommée ${download.suggestedFilename()}`, `archive named ${download.suggestedFilename()}`));
      const received = readZip(await readFile(await download.path()));
      const intact = received.length === sent.length && received.every(({ name, content }, index) => name === names[index] && content.equals(sent[index].buffer));
      if (!intact) throw new Error(say("les fichiers reçus ne sont pas ceux envoyés", "the files received are not the files sent"));
    });
  } finally {
    await browser.close();
  }
}

/** Un texte trop long, refusé, puis envoyé comme fichier : le lien s'affiche, animations comprises. */
async function longTextProblem(origin) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("texte trop long", "text too long"), async () => {
      const sender = await visitor(browser);
      await sender.goto(new URL("/", origin).href);
      await sender.getByLabel(REQUEST.write, { exact: true }).fill("x".repeat(projectConfig.limits.textMaxBytes + 1));
      for (const name of [FILES.create, "Send it as a file", FILES.create]) await sender.getByRole("button", { name, exact: true }).click();
      await sender.getByText(/#v\d+\./).waitFor();
    });
  } finally {
    await browser.close();
  }
}

/**
 * Une demande de secret, de la création à la réponse. La personne qui demande n'a gardé qu'une
 * passkey : elle revient par le lien qu'elle a envoyé, où la page la reconnaît et lui ouvre la
 * réponse. Tant qu'elle ne l'ouvre pas, l'onglet n'en retient rien : rechargé, il ne la reconnaît
 * plus. C'est peut-être l'ordinateur d'un autre, où un onglet fermé se rouvre.
 */
async function requestProblem(origin) {
  if (!isPublished("request")) return null;
  const secret = `e2e ${randomBytes(8).toString("hex")}`;
  const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    return await stage(say("demande de secret", "asking for a secret"), async () => {
      const asker = await visitor(browser);
      const claim = async (heading) => {
        await press(asker, REQUEST.own);
        await asker.getByRole("heading", { name: heading }).waitFor();
      };
      await addPasskeyKeeper(asker);
      await asker.goto(new URL(projectConfig.pages.request.en.path, origin).href);
      await press(asker, REQUEST.create);
      const link = ((await asker.getByText(/#d\d+\./).textContent()) ?? "").trim();
      await press(asker, REQUEST.addPasskey);
      await asker.getByText(REQUEST.added, { exact: true }).waitFor();

      await asker.goto(link);
      await press(asker, REQUEST.asking);
      await claim(REQUEST.waiting);
      await asker.reload();
      await asker.getByRole("button", { name: REQUEST.asking, exact: true }).waitFor();

      const helper = await visitor(browser);
      await helper.goto(link);
      await helper.getByLabel(REQUEST.write, { exact: true }).fill(secret);
      await press(helper, REQUEST.send);
      await helper.getByRole("heading", { name: REQUEST.sent }).waitFor();

      await asker.reload();
      await claim(REQUEST.arrived);
      await asker.reload();
      await claim(REQUEST.arrived);
      await press(asker, REQUEST.open);
      await asker.getByText(secret, { exact: true }).waitFor();

      const late = await visitor(browser);
      await late.goto(link);
      await late.getByRole("heading", { name: REQUEST.answered }).waitFor();
    });
  } finally {
    await browser.close();
  }
}

const service = await startWorker("wrangler.jsonc", { ...LOCAL, DEV_SKIP_ACCESS: "1" });
let problems;
try {
  const { origin } = await service.url;
  const journeys = [await withdrawalProblem(origin), await publicPagesProblem(origin)].filter((problem) => problem !== null);
  problems = [...(await checkLiveSite(origin)), ...journeys, ...(await recordedVisitProblems(origin))];
  // Si le parcours a échoué, ses comptes ne veulent plus rien dire.
  const board = problems.length === 0 ? await dashboardProblem(origin) : null;
  if (board !== null) problems.push(board);
  // Après le tableau, qui n'attend pas ces secrets-là dans ses comptes.
  problems.push(...[await severalFilesProblem(origin), await longTextProblem(origin), await requestProblem(origin), await keyboardProblem(origin)].filter((problem) => problem !== null));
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
    `Parcours réussi : fichiers conformes, un texte et un fichier ouverts une fois, puis refusés, un autre secret effacé avant d'être lu, pages lisibles sans JavaScript et muettes avant leur script, visite enregistrée conforme, tableau de bord juste, ouvert par sa seule passkey, trois fichiers arrivés tels quels dans une archive${isPublished("request") ? ", et une réponse lue par la personne qui l'avait demandée" : ""}.`,
    `Run passed: files match, a text and a file opened once, then were refused, another secret was erased before being read, pages read without JavaScript and stay blank until their script, the recorded visit matches, the dashboard, opened by its passkey alone, counted right, three files arrived intact in one archive${isPublished("request") ? ", and an answer was read by the person who had asked for it" : ""}.`,
  ),
);
