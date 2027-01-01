// Le contrôle du site en ligne, joué à chaque commit sur un Worker local : Chrome compare
// chaque fichier à la construction, puis crée un texte et un fichier, les ouvre, et vérifie
// qu'un second navigateur les trouve déjà ouverts. Un autre secret est effacé avant d'être lu,
// les pages publiques se lisent sans JavaScript et ne montrent rien avant leur script, puis une
// visite enregistrée en HAR passe le contrôle hors ligne (`pnpm live-check --har`). Le tableau
// de bord privé, relié à ce Worker, doit ensuite s'ouvrir avec sa passkey, que Chrome simule, et
// avoir compté ces trois secrets, à part de ceux des visiteurs, et prévenir un jour chargé. Trois fichiers envoyés par un seul
// lien doivent arriver tels quels, dans une archive. Un autre, trop gros pour l'onglet qui le reçoit, ne
// s'y ouvre pas. Quelqu'un répond à une demande de secret, et la personne qui l'a faite lit la réponse en
// revenant par le lien envoyé, avec une passkey ; un jour chargé, la page qui attend redemande moins souvent. Un
// texte et un fichier au nom trompeur se lisent sur un téléphone. Au clavier seul, un refus se redit à chaque essai, et le focus ne se perd pas. Le voyant du
// service n'est vert que si le Worker vient de le dire. Une photo part sans le lieu, la date ni l'appareil
// qu'elle portait ; un filigrane est sur chacune, ou rien ne part. Le lien pour offrir un café est au pied de
// l'accueil, jamais sur l'écran d'un lien. Tout du long, rien d'un secret ne doit rester dans une page, ni en
// sortir (traces.mjs). Lancé par la CI (.github/workflows/ci.yml) ; en local, `pnpm e2e` demande Google Chrome.
//
// Avec self-hosted.mjs, le même parcours sur un site installé chez quelqu'un, sans Cloudflare : chaque
// réponse de son service (src/server) doit être celle du Worker, et aucune page ne doit se donner pour
// le site officiel. Il n'a ni tableau de bord, ni construction publique à laquelle se comparer.
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { DASHBOARD_HEADERS } from "../src/dashboard/headers.ts";
import { dashboardPaths, GITHUB_API } from "../src/dashboard/protocol.ts";
import { isPublished, pageTitle, projectConfig, publicPages } from "../src/project/config/index.ts";
import { bytes as joined, exif, segment, sideOnly } from "../test/node/support/photos.ts";
import { readZip } from "../test/node/support/zip-reader.ts";
import { TRUE_OF_OFFICIAL } from "../test/server/support/official.ts";
import { say } from "./language.mjs";
import { checkHar, checkLiveSite, creationPage, declareCheck, roundTrip, sendSecret, stage, UNKNOWN_ADDRESS, visitor } from "./live-check.mjs";
import { selfHosted, startService } from "./local-service.mjs";
import { LOCAL, registry, startWorker } from "./local-worker.mjs";
import { newPasskeyLink, SETTING } from "./passkey.mjs";
import { answerProblems } from "./same-answers.mjs";
import { expectGone, expectSecretField, expectTraces, keepSecret, leaks, openBrowser, secretWord } from "./traces.mjs";

/** Ce que voit un visiteur anglophone quand il efface le secret qu'il a envoyé, puis quand le destinataire l'ouvre. */
const SCREEN = {
  erase: "Erase the secret",
  confirm: "Yes, erase it",
  erased: /^Your secret can't be opened\s+by anyone anymore\./,
  withdrawn: /^This secret was erased\s+by the person who sent it\./,
};

/** Ce que dit l'accueil sans JavaScript, le bouton qui change sa langue, et ce que répond le script à un mauvais lien ou à une adresse inconnue. */
const NEEDS_SCRIPT = { fr: "Cette page a besoin de JavaScript.", en: "This page needs JavaScript." };
const LANGUAGE_BUTTON = { fr: "Français", en: "English" };
const DAMAGED = { link: "/#v1.abime", title: /^This link is damaged\./ };
/** Une application a récrit le « # » : la clé est partie au serveur avec l'adresse. */
const EXPOSED = { link: "/%23v1.abime", title: /^This link is no longer safe\./ };
const NOWHERE = /^This link leads nowhere\./;

/** L'entrée du tableau de bord : la passkey se crée avec un lien, qui ne sert qu'une fois, puis elle seule l'ouvre. */
const DOOR = { create: "Create my passkey", enter: "Open with my passkey", leave: "Sign out", left: /^Session closed\./, linkOver: /^This link has already been used/ };
/** Le lien vers le tableau, sur la page que Cloudflare y sert aux adresses inconnues. */
const WAY_BACK = "Open the dashboard";

/** Ce que dit alors le tableau : trois secrets de test, qui entament le plafond, rien d'un visiteur, aucune erreur, et un site que GitHub n'a jamais vu en ligne. */
const BOARD = {
  today: "Today",
  used: `3 of ${projectConfig.limits.daily.creations.toLocaleString("en-US")}`,
  opened: "0 opened",
  tests: "Not counting 3 test secrets.",
  nobody: "No visitor has created a secret or a request in 7 days.",
  errors: /^No errors today/,
  verdict: /^Not online yet\./,
  calls: "Cloudflare requests",
  crowded: /^There are a lot of requests today\./,
};

/** Ce que voit un visiteur anglophone quand il envoie des fichiers ensemble, puis quand le destinataire les reçoit. */
const FILES = {
  modes: "What you're sending",
  mode: "File",
  input: "File to send",
  archive: "3 files.zip",
  create: "Create the link",
  open: "Open the secret",
  risky: /^This compressed file contains a type of file that can be dangerous \(\.exe\)\./,
  ready: /^The file is ready\./,
  save: "Save the file",
  erased: /^The file is ready\.\s+Our copy is erased\./,
  tooBig: /^This file is too big for this tab\. It hasn't been opened/,
  noRoom: /^This tab doesn't have room to keep the file\./,
  retry: "Try again",
};

/** Ce que voit un visiteur anglophone qui envoie des photos : ce qu'elles disent, leur filigrane, et ce qui les retient. */
const PHOTOS = {
  tells: "This photo says where and when it was taken, and with which device.",
  watermark: "Watermark",
  text: "Watermark text",
  preview: "Preview of the first photo with its watermark",
  archive: "2 files.zip",
  /** À plusieurs, l'option vaut pour toutes : la page le dit avant qu'on la désactive. */
  unread: /^We couldn't remove the hidden information from “abîmée\S+\.jpg”\..* turn the option off: all your photos will then be sent with their hidden information\.$/,
  unreadAlone: /^We couldn't remove the hidden information from “abîmée\S+\.jpg”\..* turn the option off to send it as it is\.$/,
  unmarked: /^We couldn't add the watermark to/,
};

/** Ce que voient, en anglais, la personne qui demande un secret, celle qui lui répond, et une troisième, arrivée après. */
const REQUEST = {
  create: "Create the request",
  privateLink: "Private link",
  addPasskey: "Add",
  added: "Added",
  caution: /^We don't know who they are\./,
  write: "Secret to send",
  send: "Send the secret",
  sent: /^Your answer was sent\./,
  keep: "Copy the status link",
  asking: "Did you create this request?",
  own: "Open with my passkey",
  waiting: /^No answer yet\./,
  checked: /^Checked /,
  given: /^If someone else gave you this private link, don't use it/,
  another: "Create a new request",
  arrived: /^The answer is here\./,
  open: "Open the secret",
  failed: /^The server isn't responding\./,
  text: /^Here's the secret\./,
  read: /^Answer already opened\./,
  answered: /^This link has been used to send an answer/,
};

/** Ce que voient, en anglais, la personne qui envoie un texte avec une phrase de passe, puis un fichier, et celle qui les lit. */
const READING = {
  lock: "Passphrase",
  choose: "Type one",
  qr: "QR code for the link",
  line: /^Copy the value of/,
  copy: "Copy the secret",
  show: "Show the secret",
  again: "Send another secret",
  moved: /has changed, or is no longer where it was\./,
  remove: "Remove the file",
  risky: /^This type of file can be dangerous\./,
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
  generate: "Generate",
  hide: "Show the passphrase",
  copyIt: "Copy",
  waiting: /^No answer yet\./,
};

/** Ce qui se voit, en anglais, en haut de l'accueil : la carte où l'on écrit, ce qui la suit, et ce qui finit le texte voisin. */
const START = { write: "Secret to send", create: "Create the link", lock: "Passphrase", typed: "Type one", below: "Ask for it with a link", textEnd: "How it works" };

/** Ce que dit en anglais le voyant du service : tout passe, la journée est pleine, ou il n'en sait rien. */
const LIGHT = { good: "Up and running", full: /^Sending paused until /, unknown: "Service status unknown", refused: /^Sending failed, because the service has reached its limit for today\./ };

/** Le lien pour offrir un café, tel qu'un visiteur anglophone le lit au pied de l'accueil. */
const SUPPORT = "Buy me a coffee";

/**
 * La page ne prend pas pour un oui un clic trop proche du premier (CONFIRM_AFTER_MS,
 * src/client/core/watch.ts), et la question finit d'abord de s'ouvrir.
 */
const CONFIRM_PAUSE_MS = 1500;

/** Une fenêtre d'ordinateur qui montre tout le haut de l'accueil, et celle d'un petit portable, trop basse pour cela. */
const TALL_WINDOW = { width: 1440, height: 900 };
const LOW_WINDOW = { width: 1280, height: 720 };

/** Un écran de téléphone : le bouton pressé est en bas de la page, le titre qui répond tout en haut. */
const PHONE = { width: 390, height: 664 };
/** Le même, une fois la page descendue : Safari a replié ses barres, et le bouton se voit en entier au-dessus du pied. */
const PHONE_AT_BOTTOM = { ...PHONE, height: 745 };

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

/** Dans la page : on part vers un autre onglet, ou on en revient. */
function setAway(away) {
  Object.defineProperty(document, "hidden", { configurable: true, value: away });
  document.dispatchEvent(new Event("visibilitychange"));
}

/**
 * Dans la page : une extension en a mis tout l'écran dans un cadre à elle, puis on la quitte, et le navigateur
 * la garde telle quelle pour « Retour ». Rend ce qu'il en remontrerait, une fois passé le temps de la reconstruire.
 */
async function leaveForGood() {
  const [shown] = document.getElementById("app").children;
  const frame = document.createElement("div");
  shown.replaceWith(frame);
  frame.append(shown);
  // React ne trouve plus ce qu'il doit retirer, et le signale : c'est attendu.
  window.addEventListener("error", (event) => event.preventDefault());
  window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  await new Promise((resolve) => setTimeout(resolve, 500));
  return document.body.textContent.trim();
}

/** Dans la page : le navigateur refuse de copier un lien, et la page le montre alors, à copier à la main. */
function refuseCopy() {
  navigator.clipboard.writeText = () => Promise.reject(new Error("refus"));
}

/** Le lien que la page montre, d'après la lettre qui en dit la sorte (src/client/app/arrival.ts). */
const linkShownBy = async (page, letter) => keepSecret(((await page.getByText(new RegExp(`#${letter}\\d+\\.`)).textContent()) ?? "").trim());

const press = (page, name) => page.getByRole("button", { name, exact: true }).click();

/** Refuse un titre qui dit notre copie effacée quand le serveur ne l'a pas confirmé. */
async function expectNotErased(page, heading) {
  const title = await page.getByRole("heading", { name: heading }).textContent();
  if (!title.endsWith("Our copy will be erased.")) throw new Error(say(`effacement annoncé, mais pas confirmé : ${title}`, `erasure announced, but not confirmed: ${title}`));
}

/** Les liens de la page qui mènent là où l'on offre un café. */
const supportLinks = (page) => page.locator(`a[href="${projectConfig.supportUrl}"]`);

/** Refuse que l'écran d'un lien demande de l'argent : la personne croirait devoir payer pour lire, ou pour répondre. */
async function expectNoSupportLink(page) {
  await page.locator("footer").getByRole("link").first().waitFor();
  if ((await supportLinks(page).count()) > 0) throw new Error(say("l'écran d'un lien propose d'offrir un café", "a link's screen offers to buy a coffee"));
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
  const browser = await openBrowser();
  try {
    return await stage(say("effacement", "erasing"), async () => {
      const { link, follow } = await sendSecret(await visitor(browser), origin, secretWord("e2e"));
      await follow.setViewportSize(PHONE_AT_BOTTOM);
      await follow.getByRole("button", { name: SCREEN.erase, exact: true }).click();
      await follow.waitForTimeout(CONFIRM_PAUSE_MS);
      await follow.getByRole("heading", { level: 1 }).evaluate(watchBottom);
      await follow.getByRole("button", { name: SCREEN.confirm, exact: true }).click();
      await follow.getByRole("heading", { name: SCREEN.erased }).evaluate(untilInSight, say("le titre reste hors de l'écran", "the title stays off screen"));
      const jump = await follow.evaluate(() => window.jump);
      if (jump > 1) throw new Error(say(`la page saute de ${jump} px quand la réponse arrive`, `the page jumps ${jump} px when the answer comes`));
      const reader = await visitor(browser);
      await reader.goto(keepSecret(link));
      await reader.getByRole("heading", { name: SCREEN.withdrawn }).waitFor();
      // Le lien de suivi reste dans l'adresse de l'une ; celui du secret, qui n'ouvre plus rien, a quitté l'onglet de l'autre.
      for (const page of [follow, reader]) {
        await expectTraces(page);
        await expectNoSupportLink(page);
      }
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
  const browser = await openBrowser();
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
      await declareCheck(asker);
      await asker.getByRole("button", { name: KEYBOARD.request, exact: true }).press("Enter");
      // Le nouveau titre n'arrive qu'une fois l'ancien effacé, et prend le focus pour s'annoncer : personne n'écrit si vite, sauf ce parcours.
      await focused(asker.getByRole("heading", { name: KEYBOARD.ready }));
      await asker.getByRole("button", { name: KEYBOARD.copy, exact: true }).press("Enter");
      // La page change de titre au retour seulement si le lien est parti, donc une fois la copie finie : le presse-papiers prend parfois son temps.
      await asker.getByText(KEYBOARD.copied, { exact: true }).waitFor();
      await asker.getByRole("button", { name: KEYBOARD.choose, exact: true }).press("Enter");
      const passphrase = asker.getByRole("textbox", { name: KEYBOARD.passphrase, exact: true });
      await expectSecretField(passphrase, { autocomplete: "new-password" });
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

/** Le voyant du service est vert parce que le Worker vient de le dire, gris quand rien ne répond, et ne reste pas vert à côté d'une création refusée. */
async function serviceLightProblem(origin) {
  const browser = await openBrowser();
  const light = (page, place, text) => page.locator(place).getByText(text).filter({ visible: true });
  /** Une page, et les questions que son voyant a posées. */
  const watched = async () => {
    const page = await visitor(browser);
    const questions = [];
    page.on("request", (request) => new URL(request.url()).pathname === "/api/service" && questions.push(request));
    return { page, questions };
  };
  try {
    return await stage(say("voyant du service", "service light"), async () => {
      const { page, questions } = await watched();
      await page.goto(origin);
      await light(page, "main", LIGHT.good).waitFor();
      await page.locator("footer").scrollIntoViewIfNeeded();
      await light(page, "footer", LIGHT.good).waitFor();
      if (questions.length !== 1) throw new Error(say(`${questions.length} questions au lieu d'une`, `${questions.length} questions instead of one`));

      if (projectConfig.creation === "public") {
        await page.route("**/api/service", (route) => route.fulfill({ json: { state: "full" } }));
        await page.route("**/api/new/text", (route) => route.fulfill({ status: 503, json: { error: "daily-limit" } }));
        await page.getByLabel(KEYBOARD.write, { exact: true }).fill("e2e");
        await press(page, KEYBOARD.create);
        await page.getByText(LIGHT.refused).waitFor();
        for (const place of ["main", "footer"]) {
          await light(page, place, LIGHT.full).waitFor();
          await light(page, place, LIGHT.good).waitFor({ state: "hidden" });
        }
      }

      const cut = (await watched()).page;
      await cut.route("**/api/service", (route) => route.abort());
      await cut.goto(origin);
      await light(cut, "main", LIGHT.unknown).waitFor();

      // Sur la page d'un lien, il est au pied : la question attend qu'on y descende.
      const reader = await watched();
      await reader.page.goto(origin + DAMAGED.link);
      await reader.page.getByRole("heading", { name: DAMAGED.title }).waitFor();
      if (reader.questions.length > 0) throw new Error(say("le voyant demande avant d'être vu", "the light asks before being seen"));
      await reader.page.locator("footer").scrollIntoViewIfNeeded();
      await light(reader.page, "footer", LIGHT.good).waitFor();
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

/**
 * Dans la page : dit si quelque chose y bouge, en la regardant une seconde après avoir attendu `delay` millisecondes.
 * Une animation compte même invisible : elle garde un téléphone éveillé pour rien.
 */
async function movesAfter(delay) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await wait(delay);
  const draw = () => [...document.querySelectorAll("canvas")].map((canvas) => canvas.toDataURL()).join();
  const animated = () => document.getAnimations().some((animation) => animation.playState === "running");
  const before = draw();
  let changes = 0;
  const observer = new MutationObserver((records) => (changes += records.length));
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  await wait(1000);
  observer.disconnect();
  return changes > 0 || animated() || draw() !== before;
}

/**
 * Ce qui bouge tout seul à côté d'un texte gêne sa lecture : passé cinq secondes, l'accueil se pose, et le bruit
 * derrière un secret fermé aussi (WCAG 2.2.2). La fenêtre montre toute la page : chaque petite scène se joue dès l'arrivée.
 */
async function settlesDown(browser, origin) {
  const settles = async (path) => {
    const page = await visitor(browser);
    await page.setViewportSize({ width: 1280, height: 9000 });
    await page.goto(origin + path);
    if (!(await page.evaluate(movesAfter, 0))) throw new Error(say(`${path} : rien ne bouge à l'arrivée, ce contrôle ne voit plus rien`, `${path}: nothing moves on arrival, this check no longer sees anything`));
    if (await page.evaluate(movesAfter, 5000)) throw new Error(say(`${path} : la page bouge encore après cinq secondes`, `${path}: the page still moves after five seconds`));
  };
  await Promise.all([projectConfig.pages.home.en.path, DAMAGED.link].map(settles));
}

/** Dans la page : le haut et le bas d'un élément, comptés depuis le haut de la page. */
function placeOnPage(element) {
  const { top, bottom } = element.getBoundingClientRect();
  return { top: top + window.scrollY, bottom: bottom + window.scrollY };
}

/**
 * Sur un ordinateur, la carte de l'accueil est à mi-hauteur du texte voisin. Quand on s'en sert, elle s'agrandit vers le
 * bas : ni le champ ni l'interrupteur ne s'en vont. Dans une fenêtre basse, elle est plus haut, et son bouton se voit
 * encore une fois la phrase de passe ouverte.
 */
async function keepCardLevel(browser, origin) {
  if (projectConfig.creation !== "public") return;
  const page = await visitor(browser);
  const place = async (element) => {
    await page.evaluate(afterTwoFrames);
    return element.evaluate(placeOnPage);
  };
  const [title, card] = [page.getByRole("heading", { level: 1 }), page.locator("form")];
  const [create, textEnd] = [START.create, START.textEnd].map((name) => page.getByRole("button", { name, exact: true }));
  const below = page.getByRole("link", { name: START.below });
  const lock = page.getByRole("switch", { name: START.lock });
  const addPassphrase = async () => {
    await lock.click();
    await page.getByPlaceholder(START.typed, { exact: true }).waitFor();
  };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(LOW_WINDOW);
  await page.goto(origin + projectConfig.pages.home.en.path);
  await addPassphrase();
  const hidden = Math.round((await place(create)).bottom - LOW_WINDOW.height);
  if (hidden > 0) throw new Error(say(`dans une fenêtre basse, le bouton de la carte dépasse de ${hidden} px`, `in a low window, the card's button sticks out by ${hidden} px`));

  await page.reload();
  await create.waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.setViewportSize(TALL_WINDOW);
  const still = { card: await place(card), text: await place(title) };
  const off = Math.round((still.card.top + (await place(below)).bottom - still.text.top - (await place(textEnd)).bottom) / 2);
  if (Math.abs(off) > 2) throw new Error(say(`la carte est à ${off} px du milieu du texte`, `the card is ${off} px away from the middle of the text`));
  await page.getByLabel(START.write, { exact: true }).fill("line\n".repeat(12));
  const moved = Math.round((await place(card)).top - still.card.top);
  const before = await place(lock);
  await addPassphrase();
  const pushed = Math.round((await place(lock)).top - before.top);
  if (moved !== 0 || pushed !== 0) throw new Error(say(`la carte bouge quand on s'en sert, de ${moved} puis ${pushed} px`, `the card moves while in use, by ${moved} then ${pushed} px`));
}

/** Le lien pour offrir un café est au pied de l'accueil, une seule fois. Ce parcours ne le suit pas : il refuse toute demande à un autre site. */
async function findSupportLink(browser, origin) {
  const { supportUrl, pages } = projectConfig;
  if (supportUrl === null) return;
  const page = await visitor(browser);
  await page.goto(origin + pages.home.en.path);
  const inNewTab = page.locator(`[href="${supportUrl}"][target="_blank"][rel="noopener noreferrer"]`);
  await page.locator("footer").getByRole("link", { name: SUPPORT, exact: true }).and(inNewTab).waitFor();
  const count = await supportLinks(page).count();
  if (count !== 1) throw new Error(say(`${count} liens pour offrir un café au lieu d'un`, `${count} links to buy a coffee instead of one`));
}

/** Un site installé chez quelqu'un ne se donne pas pour le site officiel, une fois chaque page rendue par son script. */
async function showOwnSite(browser, origin) {
  if (!selfHosted) return;
  const page = await visitor(browser);
  for (const { path } of publicPages()) {
    await page.goto(origin + path);
    await page.locator("footer").getByText(projectConfig.name.display).first().waitFor();
    const claim = TRUE_OF_OFFICIAL.exec((await page.content()).replaceAll(projectConfig.sourceUrl, ""));
    if (claim !== null) throw new Error(say(`${path} parle du site officiel : « ${claim[0]} »`, `${path} speaks of the official site: "${claim[0]}"`));
  }
}

/** Les pages publiques, avec et sans leur script. */
async function publicPagesProblem(origin) {
  const browser = await openBrowser();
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
        await expectTraces(await hideUntilScript(browser, origin, EXPOSED.link, EXPOSED.title));
      })) ??
      (await stage(say("langue de la page", "page language"), () => switchLanguage(browser, origin))) ??
      (await stage(say("comparaison", "comparison"), () => openComparison(browser, origin))) ??
      (await stage(say("lien pour offrir un café", "link to buy a coffee"), () => findSupportLink(browser, origin))) ??
      (await stage(say("site de quelqu'un", "someone's own site"), () => showOwnSite(browser, origin))) ??
      (await stage(say("carte de l'accueil", "home page card"), () => keepCardLevel(browser, origin))) ??
      (await stage(say("page au repos", "page at rest"), () => settlesDown(browser, origin)))
    );
  } finally {
    await browser.close();
  }
}

/** Un texte et un fichier, ouverts une fois et pas deux, sur un site que rien d'autre ne permet de contrôler. */
async function roundTripProblems(origin) {
  const browser = await openBrowser();
  try {
    return await roundTrip(browser, origin);
  } finally {
    await browser.close();
  }
}

/** Une visite de chaque page publique, enregistrée comme l'onglet Réseau l'exporte : le contrôle hors ligne doit la trouver conforme. */
async function recordedVisitProblems(origin) {
  const folder = await mkdtemp(join(tmpdir(), "visite-"));
  const har = join(folder, "visite.har");
  const browser = await openBrowser();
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

/** Le tableau s'est ouvert, et il a compté les trois secrets du parcours, à part des visiteurs, sans une erreur. */
async function readBoard(page) {
  const today = page.getByRole("region", { name: BOARD.today });
  for (const text of [BOARD.used, BOARD.opened, BOARD.tests]) await today.getByText(text, { exact: true }).waitFor();
  await page.getByText(BOARD.nobody, { exact: true }).waitFor();
  await page.getByText(BOARD.errors).waitFor();
  await page.getByRole("heading", { name: BOARD.verdict }).waitFor();
}

/** La jauge des requêtes, un jour chargé, puis avec un service en ligne qui ne les compte pas encore : pas de jauge, plutôt que « zéro ». */
async function readCalls(page) {
  const today = page.getByRole("region", { name: BOARD.today });
  const [gauge, crowded] = [today.getByRole("meter", { name: BOARD.calls }), today.getByText(BOARD.crowded)];
  const latest = ({ pathname, searchParams }) => pathname === dashboardPaths.totals && !searchParams.has("before");
  /** Le tableau relit la journée, avec ce compte-là. */
  const counted = async (calls) => {
    await page.route(latest, async (route) => {
      const response = await route.fetch();
      const { days } = await response.json();
      const { day, totals } = days.pop();
      await route.fulfill({ response, json: { days: [...days, { day, totals: { ...totals, calls } }] } });
    });
    await page.reload();
  };
  await counted(82_250);
  await gauge.and(page.locator('[aria-valuenow="82"][aria-valuetext="about 82%"]')).waitFor();
  await crowded.waitFor();
  await counted(undefined);
  await readBoard(page);
  if ((await gauge.count()) + (await crowded.count()) > 0) throw new Error(say("le tableau montre des requêtes que personne n'a comptées", "the dashboard shows requests nobody counted"));
  await page.unroute(latest);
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
      await readCalls(page);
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
  // Deux du même nom, dont un trop gros pour partir d'un seul morceau, et un programme, vide.
  const [twice, removed] = [secretWord("été"), `${secretWord("notes")}.txt`];
  const sent = [file(`${twice}.bin`, recordBytes * partRecords), file(`${twice}.bin`, 1000), file("vide.exe", 0)];
  const names = [`${twice}.bin`, `${twice} (2).bin`, "vide.exe"];
  const browser = await openBrowser();
  try {
    return await stage(say("plusieurs fichiers", "several files"), async () => {
      const sender = await visitor(browser);
      // En mouvement réduit, sur un téléphone, le cadre se referme d'un coup quand il ne reste qu'un fichier.
      await sender.setViewportSize(PHONE);
      await sender.emulateMedia({ reducedMotion: "reduce" });
      await sender.goto(creationPage(origin));
      await declareCheck(sender);
      await sender.getByRole("group", { name: FILES.modes }).getByText(FILES.mode, { exact: true }).click();
      const input = sender.getByLabel(FILES.input);
      await input.setInputFiles([sent[0], file(removed, 10)]);
      const cross = sender.getByRole("button", { name: `Remove ${removed}`, exact: true });
      await cross.waitFor();
      await expectTraces(sender);
      if (await cross.evaluate(staysOverSettings)) {
        throw new Error(say("le fichier retiré se voit encore, par-dessus les réglages", "the removed file still shows, over the settings"));
      }
      // Le retrait s'annonce, avec le nom du fichier.
      await expectTraces(sender);
      await input.setInputFiles([sent[1], sent[2]]);
      await sender.getByTitle(FILES.archive, { exact: true }).waitFor();
      await sender.getByRole("button", { name: FILES.create, exact: true }).click();
      const link = await linkShownBy(sender, "v");

      const reader = await visitor(browser);
      await reader.goto(link);
      await reader.getByRole("button", { name: FILES.open, exact: true }).click();
      await reader.getByText(FILES.risky).waitFor();
      await expectNotErased(reader, FILES.ready);
      const [download] = await Promise.all([reader.waitForEvent("download"), reader.getByRole("button", { name: FILES.save, exact: true }).click()]);
      if (download.suggestedFilename() !== FILES.archive) throw new Error(say(`archive nommée ${download.suggestedFilename()}`, `archive named ${download.suggestedFilename()}`));
      const received = readZip(await readFile(await download.path()));
      const intact = received.length === sent.length && received.every(({ name, content }, index) => name === names[index] && content.equals(sent[index].buffer));
      if (!intact) throw new Error(say("les fichiers reçus ne sont pas ceux envoyés", "the files received are not the files sent"));
      await reader.getByRole("heading", { name: FILES.erased }).waitFor();
      await expectTraces(reader);
    });
  } finally {
    await browser.close();
  }
}

/** Dans la page : au-delà de cette taille, un Blob se crée sans erreur et ne se relit pas, comme en navigation privée sur Android. */
function leaveLittleRoom(bytes) {
  const { arrayBuffer, slice } = Blob.prototype;
  const lost = new WeakSet();
  globalThis.roomForBlobs = bytes;
  Object.assign(Blob.prototype, {
    arrayBuffer() {
      return lost.has(this) ? Promise.reject(new DOMException("illisible", "NotReadableError")) : arrayBuffer.apply(this);
    },
    slice(...range) {
      const part = slice.apply(this, range);
      if (lost.has(this)) lost.add(part);
      return part;
    },
  });
  globalThis.Blob = class extends Blob {
    constructor(...content) {
      super(...content);
      if (this.size > globalThis.roomForBlobs) lost.add(this);
    }
  };
}

/** Un fichier que l'onglet ne pourrait pas garder se refuse sans être ouvert. Si la page l'ignorait, elle le dit, et le redonne une fois la place faite. */
async function littleRoomProblem(origin) {
  const [name, content] = [`${secretWord("video")}.bin`, randomBytes(300_000)];
  const browser = await openBrowser();
  const crampedTab = async () => {
    const page = await visitor(browser);
    await page.addInitScript(leaveLittleRoom, 200_000);
    return page;
  };
  try {
    return await stage(say("fichier trop gros pour l'onglet", "file too big for the tab"), async () => {
      const [sender, warned, surprised] = [await visitor(browser), await crampedTab(), await crampedTab()];
      await sender.goto(creationPage(origin));
      await declareCheck(sender);
      await sender.getByRole("group", { name: FILES.modes }).getByText(FILES.mode, { exact: true }).click();
      await sender.getByLabel(FILES.input).setInputFiles({ name, mimeType: "application/octet-stream", buffer: content });
      await press(sender, FILES.create);
      const link = await linkShownBy(sender, "v");

      await warned.goto(link);
      await press(warned, FILES.open);
      await warned.getByText(FILES.tooBig).waitFor();
      await expectTraces(warned, "history.state");

      // Sans réponse du serveur avant l'ouverture, la page ne sait pas ce qui l'attend.
      await surprised.route("**/api/status", (route) => route.abort());
      await surprised.goto(link);
      await press(surprised, FILES.open);
      await surprised.getByText(FILES.noRoom).waitFor();
      await surprised.evaluate(() => (globalThis.roomForBlobs = Infinity));
      await press(surprised, FILES.retry);
      await expectNotErased(surprised, FILES.ready);
      const [download] = await Promise.all([surprised.waitForEvent("download"), press(surprised, FILES.save)]);
      if (!content.equals(await readFile(await download.path()))) throw new Error(say("le fichier reçu n'est pas celui envoyé", "the file received is not the file sent"));
      await surprised.getByRole("heading", { name: FILES.erased }).waitFor();
      await expectTraces(surprised);
    });
  } finally {
    await browser.close();
  }
}

/** Dans la page : une photo rangée couchée, d'une couleur par quart, pour savoir où va chacun. */
async function drawPhoto() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1200, height: 800 });
  const context = canvas.getContext("2d");
  for (const [index, color] of ["#e02020", "#20e020", "#2020e0", "#e0e020"].entries()) {
    context.fillStyle = color;
    context.fillRect((index % 2) * 600, Math.floor(index / 2) * 400, 600, 400);
  }
  const photo = await new Promise((drawn) => canvas.toBlob(drawn, "image/jpeg", 0.9));
  return [...new Uint8Array(await photo.arrayBuffer())];
}

/** Dans la page : la couleur de chaque quart d'une image, de gauche à droite puis de haut en bas, et ce qu'en recouvre autre chose. */
async function lookAtQuarters(content) {
  const image = await createImageBitmap(new Blob([Uint8Array.from(content)]));
  const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  const [width, height] = [image.width / 2, image.height / 2];
  const quarters = [0, 1, 2, 3].map((index) => {
    const { data } = context.getImageData((index % 2) * width, Math.floor(index / 2) * height, width, height);
    const counts = {};
    for (let at = 0; at < data.length; at += 4) {
      const color = [data[at], data[at + 1], data[at + 2]].map((value) => value >> 6).join("");
      counts[color] = (counts[color] ?? 0) + 1;
    }
    const [[color, count]] = Object.entries(counts).toSorted(([, one], [, other]) => other - one);
    return { color, covered: 1 - count / (width * height) };
  });
  return { size: `${image.width}x${image.height}`, colors: quarters.map(({ color }) => color).join(), covered: quarters.map(({ covered }) => covered) };
}

/** Dans la page : une image demandée revient vide, comme sur un iPhone à court de mémoire, qui n'en dit rien. */
function returnBlankImages() {
  const { toBlob } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.toBlob = function (...asked) {
    toBlob.apply(Object.assign(document.createElement("canvas"), { width: this.width, height: this.height }), asked);
  };
}

/** Une photo part sans ce que l'appareil y a noté ; puis deux, avec un texte en travers de chacune. Si l'une ne peut pas l'avoir, rien ne part. */
async function photosProblem(origin) {
  const browser = await openBrowser();
  const photo = (name, content) => ({ name, mimeType: "image/jpeg", buffer: Buffer.from(content) });
  const choose = async (page, ...photos) => {
    await page.getByRole("group", { name: FILES.modes }).getByText(FILES.mode, { exact: true }).click();
    await page.getByLabel(FILES.input).setInputFiles(photos);
  };
  const receive = async (link) => {
    const reader = await visitor(browser);
    await reader.goto(link);
    await press(reader, FILES.open);
    const save = reader.getByRole("button", { name: FILES.save, exact: true });
    const [download] = await Promise.all([reader.waitForEvent("download"), save.click()]);
    return { reader, name: download.suggestedFilename(), content: await readFile(await download.path()) };
  };
  try {
    return await stage(say("photos", "photos"), async () => {
      const [sender, cramped] = [await visitor(browser), await visitor(browser)];
      await sender.goto(creationPage(origin));
      await declareCheck(sender);
      const drawn = Uint8Array.from(await sender.evaluate(drawPhoto));
      const noted = (notes) => joined(drawn.subarray(0, 2), segment(0xe1, joined("Exif", 0, 0, notes)), drawn.subarray(2));
      const taken = noted(exif({ orientation: 6 }));

      const word = secretWord("plage");
      await choose(sender, photo(`${word}-20261224_184207.jpg`, taken));
      await sender.getByText(PHOTOS.tells, { exact: true }).waitFor();
      await expectTraces(sender);
      await press(sender, FILES.create);
      const plain = await receive(await linkShownBy(sender, "v"));
      if (plain.name !== `${word}.jpg`) throw new Error(say(`photo nommée ${plain.name}`, `photo named ${plain.name}`));
      // Il ne reste des notes de l'appareil que le sens de l'image, et l'image n'a pas changé d'un octet.
      if (!plain.content.equals(noted(sideOnly(6)))) throw new Error(say("la photo garde ce qu'elle disait, ou son image a changé", "the photo keeps what it said, or its image changed"));

      await press(sender, READING.again);
      await choose(sender, photo(`${secretWord("recto")}.jpg`, taken), photo(`${secretWord("verso")}.jpg`, taken));
      await sender.getByRole("switch", { name: PHOTOS.watermark }).click();
      const text = sender.getByLabel(PHOTOS.text);
      await expectSecretField(text);
      // Des caractères qui ne se voient pas ne marqueraient rien.
      await text.fill("\u200b\u200b");
      await press(sender, FILES.create);
      await sender.getByText(PHOTOS.unmarked).waitFor();
      await text.fill(secretWord("Copy for"));
      await sender.getByRole("img", { name: PHOTOS.preview }).waitFor();
      await expectTraces(sender);
      await press(sender, FILES.create);
      const marked = await receive(await linkShownBy(sender, "v"));
      if (marked.name !== PHOTOS.archive) throw new Error(say(`archive nommée ${marked.name}`, `archive named ${marked.name}`));
      for (const { name, content } of readZip(marked.content)) {
        const { size, colors, covered } = await marked.reader.evaluate(lookAtQuarters, [...content]);
        // Remise droite : le bas passe à gauche. Dans chaque quart, le texte couvre un peu de l'image, jamais tout.
        const upright = size === "800x1200" && colors === "003,300,330,030";
        const lines = covered.every((share) => share > 0.03 && share < 0.5);
        if (!upright || !lines || content.includes("Exif")) {
          throw new Error(say(`filigrane manquant ou photo de travers : ${name}, ${size}, ${colors}, ${covered}`, `missing watermark or photo askew: ${name}, ${size}, ${colors}, ${covered}`));
        }
      }

      let asked = 0;
      cramped.on("request", (request) => (asked += request.url().includes("/api/new") ? 1 : 0));
      await cramped.addInitScript(returnBlankImages);
      await cramped.goto(creationPage(origin));
      const [torn, permit] = [`${secretWord("abîmée")}.jpg`, `${secretWord("permis")}.jpg`];
      await choose(cramped, photo(permit, taken), photo(torn, [0xff, 0xd8, 0xff, 0, 1, 2, 3]));
      await cramped.getByText(PHOTOS.unread).waitFor();
      await expectTraces(cramped);
      await press(cramped, `Remove ${permit}`);
      await cramped.getByText(PHOTOS.unreadAlone).waitFor();
      await press(cramped, READING.remove);
      await choose(cramped, photo(permit, taken));
      await cramped.getByRole("switch", { name: PHOTOS.watermark }).click();
      await cramped.getByLabel(PHOTOS.text).fill(secretWord("Copy for"));
      await press(cramped, FILES.create);
      await cramped.getByText(PHOTOS.unmarked).waitFor();
      await expectTraces(cramped);
      if (asked > 0) throw new Error(say("une photo est partie sans son filigrane", "a photo left without its watermark"));
    });
  } finally {
    await browser.close();
  }
}

/** Un texte trop long, refusé, puis envoyé comme fichier : le lien s'affiche, animations comprises. */
async function longTextProblem(origin) {
  const browser = await openBrowser();
  try {
    return await stage(say("texte trop long", "text too long"), async () => {
      const sender = await visitor(browser);
      await sender.goto(new URL("/", origin).href);
      await declareCheck(sender);
      await sender.getByLabel(REQUEST.write, { exact: true }).fill("x".repeat(projectConfig.limits.textMaxBytes + 1));
      for (const name of [FILES.create, "Send it as a file", FILES.create]) await sender.getByRole("button", { name, exact: true }).click();
      await sender.getByText(/#v\d+\./).waitFor();
    });
  } finally {
    await browser.close();
  }
}

/**
 * Un texte et sa phrase de passe. Sur un téléphone, même dézoomé, la page se méfie davantage : copier le
 * texte le masque, et toucher la barre d'adresse aussi, avant comme après son arrivée.
 */
async function readTextOnPhone(sender, reader, origin) {
  const [login, password, phrase] = ["marie", "sesame", "phrase"].map(secretWord);
  const [text, lock, asked] = [sender.getByLabel(REQUEST.write, { exact: true }), sender.getByPlaceholder(READING.choose), reader.getByLabel(READING.lock, { exact: true })];
  await sender.goto(creationPage(origin));
  await declareCheck(sender);
  await text.fill(`Login: ${login}\nPassword: <b>${password}</b>`);
  await sender.getByRole("switch", { name: READING.lock }).click();
  await lock.fill(phrase);
  for (const field of [text, lock]) await expectSecretField(field);
  await press(sender, FILES.create);
  const link = await linkShownBy(sender, "v");
  await expectTraces(sender);
  // Une photo de l'écran suffirait à ouvrir le secret : le QR code attend qu'on le demande.
  if ((await sender.getByRole("img", { name: READING.qr }).count()) > 0) throw new Error(say("le QR code s'affiche sans qu'on le demande", "the QR code shows without being asked for"));

  await reader.goto(link);
  await asked.fill(phrase);
  await expectSecretField(asked);
  // Le temps d'ouvrir, l'onglet garde le lien dans son état, et nulle part ailleurs.
  await expectTraces(reader, "history.state");
  // La confirmation du serveur se perd en route.
  await reader.route("**/api/received", (route) => route.abort());
  await reader.evaluate(() => (document.hasFocus = () => false));
  await press(reader, FILES.open);
  await expectNotErased(reader, REQUEST.text);
  await expectGone(reader);
  await reader.evaluate(() => delete document.hasFocus);
  await press(reader, READING.show);
  await reader.getByRole("button", { name: READING.line }).last().waitFor();
  await expectTraces(reader);
  await expectNoSupportLink(reader);
  for (const leave of [() => press(reader, READING.copy), () => reader.evaluate(() => window.dispatchEvent(new Event("blur")))]) {
    await leave();
    await expectGone(reader);
    await press(reader, READING.show);
    await reader.getByText(`<b>${password}</b>`, { exact: true }).waitFor();
  }
  if ((await reader.evaluate(leaveForGood)) !== "") throw new Error(say("« Retour » remontrerait la page quittée", "“Back” would show the page that was left"));
}

/** Ensuite, dans les mêmes onglets, un fichier dont le nom, coupé trop tôt, passerait pour celui d'une facture. */
async function readTrapOnPhone(sender, reader, folder) {
  const [name, extension] = [`${secretWord("facture")}.pdf${" ".repeat(60)}`, ".settingcontent-ms"];
  const path = join(folder, name + extension);
  const choose = async () => {
    await writeFile(path, "piège");
    await sender.getByLabel(FILES.input).setInputFiles(path);
  };
  await press(sender, READING.again);
  await sender.getByRole("group", { name: FILES.modes }).getByText(FILES.mode, { exact: true }).click();
  // Effacé du disque avant de partir, il est nommé dans ce que dit la page.
  await choose();
  await rm(path);
  await press(sender, FILES.create);
  await sender.getByText(READING.moved).waitFor();
  await expectTraces(sender);
  await press(sender, READING.remove);
  await choose();
  await press(sender, FILES.create);
  const link = await linkShownBy(sender, "v");
  await expectTraces(sender);

  // Collé dans le même onglet, un autre lien ne change que la fin de l'adresse : la page doit la relire, et l'en retirer.
  await reader.setViewportSize(PHONE);
  await reader.goto(link);
  await press(reader, FILES.open);
  for (const warning of [reader.getByText(READING.risky), reader.getByText(extension, { exact: true })]) {
    await warning.evaluate(untilInSight, say("le fichier reçu ne montre pas qu'il est dangereux", "the file received does not show that it is dangerous"));
  }
  await expectTraces(reader, "history.state");
}

/** Deux secrets écrits sur un ordinateur, et lus sur un téléphone. */
async function phoneProblem(origin) {
  const folder = await mkdtemp(join(tmpdir(), "piege-"));
  const browser = await openBrowser();
  try {
    const sender = await visitor(browser);
    const zoomedOut = { width: 2 * PHONE.width, height: 2 * PHONE.height };
    const phone = await browser.newContext({ locale: "en-US", viewport: zoomedOut, screen: PHONE, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    await phone.grantPermissions(["clipboard-write"], { origin });
    const reader = await phone.newPage();
    return (
      (await stage(say("texte lu sur un téléphone", "text read on a phone"), () => readTextOnPhone(sender, reader, origin))) ??
      (await stage(say("fichier au nom trompeur", "file with a misleading name"), () => readTrapOnPhone(sender, reader, folder)))
    );
  } finally {
    await browser.close();
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * Une personne ouvre, sur un téléphone, le lien privé d'une demande. Si quelqu'un le lui a donné, il lirait
 * aussi la réponse : la page le dit avant de montrer quoi envoyer, même rechargée, et mène à une demande à soi.
 */
async function openGivenLink(page, privateLink) {
  const caution = page.getByText(REQUEST.given);
  await page.setViewportSize(PHONE);
  await page.goto(privateLink);
  await caution.evaluate(untilInSight, say("l'avertissement reste hors de l'écran", "the warning stays off screen"));
  await page.reload();
  await caution.waitFor();
  await page.getByRole("link", { name: REQUEST.another, exact: true }).click();
  await page.getByRole("button", { name: REQUEST.create, exact: true }).waitFor();
  await expectTraces(page);
}

/** Une phrase générée, masquée, puis copiée, ce que le navigateur refuse. Rien ne sort à la main d'un champ masqué : la page la montre donc, déjà sélectionnée. */
async function copyPassphraseByHand(page) {
  const phrase = page.getByLabel(KEYBOARD.passphrase, { exact: true });
  await press(page, KEYBOARD.choose);
  await press(page, KEYBOARD.generate);
  keepSecret(await phrase.inputValue());
  await press(page, KEYBOARD.hide);
  await expectSecretField(phrase, { autocomplete: "new-password" });
  await page.locator("form").getByRole("button", { name: KEYBOARD.copyIt, exact: true }).click();
  await page.waitForFunction((field) => field.type === "text" && field.value !== "" && field.selectionEnd - field.selectionStart === field.value.length, await phrase.elementHandle());
  // Refermé sans être enregistré : elle n'a servi à rien, et ne reste nulle part.
  await press(page, KEYBOARD.choose);
}

/**
 * Une demande de secret, de la création à la réponse. La personne qui demande n'a gardé qu'une
 * passkey : elle revient par le lien qu'elle a envoyé, où la page la reconnaît et lui ouvre la
 * réponse. Rechargé, l'onglet ne la reconnaît plus : c'est peut-être l'ordinateur d'un autre, où un
 * onglet fermé se rouvre. Si l'ouverture a coupé, il ne garde que de quoi la reprendre, une fois la
 * personne reconnue de nouveau.
 */
async function requestProblem(origin) {
  if (!isPublished("request")) return null;
  const secret = secretWord("e2e");
  const legal = projectConfig.pages.legal.en.path;
  const browser = await openBrowser();
  try {
    return await stage(say("demande de secret", "asking for a secret"), async () => {
      const asker = await visitor(browser);
      const claim = async (heading) => {
        await press(asker, REQUEST.own);
        await asker.getByRole("heading", { name: heading }).waitFor();
      };
      await addPasskeyKeeper(asker);
      await asker.goto(new URL(projectConfig.pages.request.en.path, origin).href);
      await declareCheck(asker);
      await press(asker, REQUEST.create);
      const link = await linkShownBy(asker, "d");
      await asker.evaluate(refuseCopy);
      await asker.getByRole("group", { name: REQUEST.privateLink }).getByRole("button").click();
      await openGivenLink(await visitor(browser), await linkShownBy(asker, "r"));
      await copyPassphraseByHand(asker);
      await press(asker, REQUEST.addPasskey);
      await asker.getByText(REQUEST.added, { exact: true }).waitFor();
      // Le temps d'attendre, l'onglet garde le lien privé dans son état, et nulle part ailleurs.
      await expectTraces(asker, "history.state");
      await expectNoSupportLink(asker);
      await asker.reload();
      await linkShownBy(asker, "d");
      if ((await asker.getByText(REQUEST.given).count()) > 0) throw new Error(say("la page met en garde contre sa propre demande", "the page warns about one's own request"));

      await asker.goto(link);
      await press(asker, REQUEST.asking);
      await claim(REQUEST.waiting);
      await expectTraces(asker);
      await asker.reload();
      await asker.getByRole("button", { name: REQUEST.asking, exact: true }).waitFor();

      // Un lien reçu s'ouvre souvent sur un téléphone : on y lit, avant d'écrire, que personne ne sait qui demande.
      const helper = await visitor(browser);
      await helper.setViewportSize(PHONE);
      await helper.goto(link);
      await declareCheck(helper);
      await helper.getByText(REQUEST.caution).evaluate(untilInSight, say("l'avertissement reste hors de l'écran", "the warning stays off screen"));
      await expectNoSupportLink(helper);
      await helper.getByLabel(REQUEST.write, { exact: true }).fill(secret);
      await press(helper, REQUEST.send);
      await helper.getByRole("heading", { name: REQUEST.sent }).waitFor();
      await helper.evaluate(refuseCopy);
      await press(helper, REQUEST.keep);
      await linkShownBy(helper, "s");
      await expectTraces(helper);

      await asker.reload();
      await claim(REQUEST.arrived);
      await expectTraces(asker);
      await asker.reload();
      await claim(REQUEST.arrived);
      // Le serveur ouvre la réponse, qui se perd en route : il ne la redonnera qu'au jeton que garde cet onglet.
      await asker.route("**/api/open", (route) => route.fetch().then(() => route.abort()), { times: 1 });
      await press(asker, REQUEST.open);
      await asker.getByText(REQUEST.failed).waitFor();
      await expectTraces(asker, "reader token");
      await asker.reload();
      await claim(REQUEST.arrived);
      // Partie avant que le texte n'arrive, elle ne le trouve pas affiché en revenant ; repartie, il se masque encore.
      await asker.evaluate(setAway, true);
      await press(asker, REQUEST.open);
      await asker.getByRole("heading", { name: REQUEST.text }).waitFor();
      await expectGone(asker);
      await asker.evaluate(setAway, false);
      await press(asker, READING.show);
      await asker.getByText(secret, { exact: true }).waitFor();
      await expectTraces(asker);
      await asker.evaluate(setAway, true);
      await expectGone(asker);
      await asker.evaluate(setAway, false);
      // Un lien du site prend la place de cette page : « Retour » n'y ramène pas.
      const before = await asker.evaluate(() => history.length);
      await asker.locator(`footer a[href="${legal}"]`).click();
      await asker.waitForURL(origin + legal);
      if ((await asker.evaluate(() => history.length)) > before) throw new Error(say("« Retour » ramène à un secret", "“Back” leads to a secret"));

      // Revenue après l'avoir lue, elle apprend que la réponse est ouverte, et non qu'un lien ne marche plus : elle n'en a pas reçu.
      await asker.goto(link);
      await claim(REQUEST.read);
      // Ce qu'elle peut faire ensuite, c'est redemander : le bouton y mène.
      await asker.getByRole("link", { name: REQUEST.another }).waitFor();
      await expectTraces(asker);

      const late = await visitor(browser);
      await late.goto(link);
      await late.getByRole("heading", { name: REQUEST.answered }).waitFor();
    });
  } finally {
    await browser.close();
  }
}

/**
 * Un jour chargé, le serveur conseille une heure de pause à qui attend une réponse. La page, qui redemande d'habitude
 * tous les quarts d'heure, doit le suivre, et redemander quand même. Ici, seule l'horloge du navigateur est fausse.
 */
async function busyDayProblem(origin) {
  if (!isPublished("request")) return null;
  const browser = await openBrowser();
  try {
    return await stage(say("attente d'une réponse un jour chargé", "waiting for an answer on a busy day"), async () => {
      const page = await visitor(browser);
      await page.route("**/api/request/collect", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...(await response.json()), pauseSeconds: 3600 } });
      });
      await page.clock.install();
      await page.goto(new URL(projectConfig.pages.request.en.path, origin).href);
      await declareCheck(page);
      await press(page, REQUEST.create);
      await linkShownBy(page, "d");
      // L'heure d'avant s'efface en fondu, donc jamais tant que l'horloge est fausse : la plus récente est la dernière.
      const checked = page.getByText(REQUEST.checked).last();
      /** Un quart d'heure passe, et la page redemande : elle affiche alors une autre heure. Sinon, échoue. */
      const asksAgain = async (timeout) => {
        const before = await checked.textContent();
        await page.clock.fastForward("15:00");
        await checked.filter({ hasNotText: before }).waitFor({ timeout });
      };
      // Chaque pause s'allonge d'un quart : après la vingt-quatrième question, la suivante dépasse un quart d'heure.
      for (let question = 0; question < 24; question++) await asksAgain();
      const early = await asksAgain(5000).then(() => true, () => false);
      if (early) throw new Error(say("la page redemande sans suivre le conseil du serveur", "the page asks again without following the server's advice"));
      await asksAgain();
    });
  } finally {
    await browser.close();
  }
}

const service = await startService();
/** Une faute volontaire est-elle à l'essai ? Le premier problème suffit alors à la refuser. */
const firstOnly = process.env.FIRST_PROBLEM_ONLY === "1";
const problems = [];
try {
  const { origin } = await service.url;
  const counted = [withdrawalProblem, publicPagesProblem, ...(selfHosted ? [roundTripProblems, answerProblems] : [checkLiveSite, recordedVisitProblems])];
  const others = [severalFilesProblem, littleRoomProblem, photosProblem, longTextProblem, requestProblem, busyDayProblem, phoneProblem, keyboardProblem, serviceLightProblem];
  // Pendant un sabotage (scripts/sabotage.mjs), les écrans où passe un secret viennent d'abord, et le tableau de bord,
  // dont les comptes supposent l'autre ordre, attend le parcours ordinaire.
  const journeys = firstOnly ? [...others.toReversed(), ...counted] : [...counted, ...(selfHosted ? [] : [dashboardProblem]), ...others];
  for (const journey of journeys) {
    if (firstOnly && problems.length > 0) break;
    // Si le parcours a échoué, ses comptes ne veulent plus rien dire.
    if (journey === dashboardProblem && problems.length > 0) continue;
    problems.push(...[(await journey(origin)) ?? []].flat());
    // Un site installé ne croit pas l'adresse que se donne chaque visiteur (traces.mjs) : ils ont tous celle de ce poste et,
    // sur une machine rapide, dépasseraient ensemble la limite de créations par minute. Relancé, le service ne compte plus les leurs.
    if (selfHosted) await service.restart();
  }
  problems.push(...leaks(origin));
} finally {
  await service.dispose();
  await rm(registry, { recursive: true, force: true });
}
if (problems.length > 0) {
  console.error(`${say("Parcours en échec :", "Run failed:")}\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
if (selfHosted) {
  console.log(say("Parcours réussi sans Cloudflare, et chaque réponse est celle du Worker.", "Run passed without Cloudflare, and every answer is the Worker's."));
  process.exit();
}
const dashboard = firstOnly ? "" : say(", tableau de bord juste, ouvert par sa seule passkey", ", the dashboard, opened by its passkey alone, counted right");
console.log(
  say(
    `Parcours réussi : fichiers conformes, un texte et un fichier ouverts une fois, puis refusés, un autre secret effacé avant d'être lu, pages lisibles sans JavaScript et muettes avant leur script, visite enregistrée conforme${dashboard}, trois fichiers arrivés tels quels dans une archive, un fichier trop gros pour l'onglet refusé sans être ouvert, des photos sans ce qu'elles ne montraient pas et un filigrane sur chacune, un voyant du service qui ne ment pas${isPublished("request") ? ", une réponse lue par la personne qui l'avait demandée" : ""}, et rien d'un secret resté dans une page, ni sorti d'elle.`,
    `Run passed: files match, a text and a file opened once, then were refused, another secret was erased before being read, pages read without JavaScript and stay blank until their script, the recorded visit matches${dashboard}, three files arrived intact in one archive, a file too big for the tab was refused without being opened, photos left without what they did not show and with a watermark on each, the service light told the truth${isPublished("request") ? ", an answer was read by the person who had asked for it" : ""}, and nothing of a secret stayed in a page or left it.`,
  ),
);
