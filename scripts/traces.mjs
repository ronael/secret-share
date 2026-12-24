// Ce qu'une page ne doit laisser nulle part : un secret, son lien, sa phrase de passe, un nom de fichier.
// e2e.mjs note ici ce qu'il invente et chaque lien qu'il obtient. À chaque étape, il demande ce qu'il en
// reste dans l'onglet, dans le stockage du navigateur ou à portée de sa traduction ; et à la fin du
// parcours, ce que les pages ont demandé au réseau et dit à la console.
import { randomBytes } from "node:crypto";
import { projectConfig } from "../src/project/config/index.ts";
import { say } from "./language.mjs";
import { openChrome } from "./live-check.mjs";

/** Ce qui ne doit sortir de nulle part. */
const secrets = new Set();
/** Tout ce que les pages ont demandé au réseau. */
const requests = [];
/** Tout ce que leur code a dit à la console, erreurs comprises. */
const said = [];
let visitors = 0;

/** Un mot à cacher : sa marque, au hasard, se reconnaît où qu'il finisse. */
export function secretWord(name) {
  const mark = randomBytes(6).toString("hex");
  secrets.add(mark);
  return `${name}-${mark}`;
}

/** Retient l'identifiant et la clé d'un lien. */
export function keepSecret(link) {
  const [, id, key] = link.slice(link.indexOf("#")).split(".");
  secrets.add(id).add(key);
  return link;
}

/** Un Chrome dont on suit toutes les pages, même celles qu'ouvre un lien. */
export async function openBrowser() {
  const browser = await openChrome([]);
  browser.on("context", (context) => {
    // Chaque visiteur a sa connexion, comme en ligne, où Cloudflare en donne l'adresse au Worker par cet en-tête :
    // venus tous de la même, ils dépasseraient ensemble la limite de créations par minute.
    visitors += 1;
    void context.setExtraHTTPHeaders({ "CF-Connecting-IP": `192.0.2.${visitors}` });
    context.on("request", (request) => requests.push(request));
    // Sans argument, c'est le navigateur qui parle, et souvent d'une demande que le parcours a coupée exprès.
    context.on("console", (message) => (message.args().length > 0 || message.text().includes("Content Security Policy")) && said.push(message.text()));
    context.on("weberror", (thrown) => said.push(thrown.error().message));
  });
  return browser;
}

/** Ce que les pages ont laissé sortir : un mot dans la console, une demande à un autre site, un secret dans une requête. */
export function leaks(origin) {
  const problems = said.map((text) => say(`dans la console : ${text}`, `in the console: ${text}`));
  for (const request of requests) {
    const url = request.url();
    if (new URL(url).origin !== origin) problems.push(say(`demande à un autre site : ${url}`, `request to another site: ${url}`));
    // L'identifiant voyage dans son en-tête, et là seulement.
    const headers = Object.entries(request.headers()).filter(([name]) => name !== "secret-id");
    const told = [url, headers, request.postData()].join("\n");
    if ([...secrets].some((secret) => told.includes(secret))) problems.push(say(`secret parti au serveur : ${url}`, `secret sent to the server: ${url}`));
  }
  return [...new Set(problems)];
}

/**
 * Dans la page : où il reste quelque chose d'un secret. La traduction en est un endroit : celle du
 * navigateur envoie à un service en ligne tout texte et toute bulle qu'on ne lui retire pas.
 */
async function lookForTraces({ hidden, id }) {
  const holds = (text) => hidden.some((secret) => (text ?? "").includes(secret));
  // Ce qu'une page peut garder, et rien d'autre : la langue choisie, et le fait qu'une passkey a déjà servi.
  const allowed = { [`${id}.locale`]: /^(?:fr|en)$/, [`${id}.passkey`]: /^1$/ };
  const stored = Object.entries(localStorage).filter(([name, value]) => !allowed[name]?.test(value));
  const others = [...Object.keys(sessionStorage), ...(await indexedDB.databases()), ...(await caches.keys())];
  const ownText = (element) => [...element.childNodes].map((node) => (node.nodeType === Node.TEXT_NODE ? node.data : "")).join("");
  const readable = (element) => [ownText(element), ...["title", "placeholder", "alt", "aria-label"].map((name) => element.getAttribute(name))];
  // Un jeton de lecture, seul, n'ouvre rien ; avec quoi que ce soit d'autre, l'onglet en garde trop.
  const readerAlone = Object.keys(history.state ?? {}).join() === "reader";
  const traces = {
    "reader token": readerAlone,
    "history.state": history.state !== null && !readerAlone,
    storage: stored.length + others.length > 0 || document.cookie !== "",
    title: holds(document.title),
    "link to another site": [...document.links].some((link) => link.origin !== location.origin && holds(link.href)),
    translation: [...document.querySelectorAll("body *")].some((element) => element.translate && readable(element).some(holds)),
  };
  return Object.keys(traces).filter((place) => traces[place]);
}

/** Un lien qui permet de lire, à la fin d'une adresse. */
const READING_LINK = /(?:#|%23)[vr]\d/i;

/** Refuse qu'il reste quelque chose d'un secret ailleurs que dans `expected`, historique de l'onglet compris. */
export async function expectTraces(page, ...expected) {
  // Cette session reste ouverte : la fermer éteindrait la passkey que Chrome simule dans l'onglet.
  const devtools = await page.context().newCDPSession(page);
  const { entries } = await devtools.send("Page.getNavigationHistory");
  const found = await page.evaluate(lookForTraces, { hidden: [...secrets], id: projectConfig.id });
  if (entries.some(({ url }) => READING_LINK.test(url))) found.unshift("address");
  if (found.join() === expected.join()) return;
  const [where, only] = [found, expected].map((places) => places.join(", ") || "-");
  throw new Error(say(`le secret laisse une trace : ${where} (attendu : ${only})`, `the secret leaves a trace: ${where} (expected: ${only})`));
}

/** Attend qu'il n'y ait plus aucun secret dans la page, même invisible, ou refuse. */
export async function expectGone(page) {
  const gone = page.waitForFunction((hidden) => !hidden.some((secret) => document.documentElement.outerHTML.includes(secret)), [...secrets], { timeout: 10_000 });
  await gone.catch(() => {
    throw new Error(say("le secret masqué est encore dans la page", "the hidden secret is still in the page"));
  });
}

/** Ce que porte tout champ où l'on écrit un secret : chaque aide du navigateur ou d'une extension y est éteinte. */
const NO_HELP = {
  autocapitalize: "off",
  autocorrect: "off",
  spellcheck: "false",
  translate: "no",
  writingsuggestions: "false",
  "data-gramm": "false",
  "data-gramm_editor": "false",
  "data-enable-grammarly": "false",
  "data-lt-active": "false",
};
/** Et ce qui empêche le navigateur et chaque gestionnaire de mots de passe de le retenir. */
const NO_MEMORY = {
  autocomplete: "off",
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-protonpass-ignore": "true",
  "data-form-type": "other",
};

/** Refuse un champ mal protégé, tel que la page l'a rendu. `memory` : ce qu'une phrase de passe à soi laisse, elle, retenir. */
export async function expectSecretField(field, memory = NO_MEMORY) {
  const wrong = await field.evaluate((element, expected) => Object.keys(expected).filter((name) => element.getAttribute(name) !== expected[name]), { ...NO_HELP, ...memory });
  if (wrong.length > 0) throw new Error(say(`champ de secret mal protégé : ${wrong.join(", ")}`, `badly protected secret field: ${wrong.join(", ")}`));
}
