import { basename, dirname, join } from "node:path";
import { ApiError } from "../../client/core/http";
import { isRiskyFile } from "../../client/features/open/risky-file";
import { createUnsealer, peekSecret, type UnsealedSecret, type UnsealFn } from "../../client/features/open/usecases/open-secret";
import { CryptoError, normalizePassphrase, type SecretLink } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import type { SecretInfo } from "../../shared/secret-state";
import type { Options } from "../arguments";
import { EXIT, Failure } from "../exit";
import { numbered, safeFileName } from "../file-names";
import type { SecretServer } from "../ports";
import { explain, goneFailure, sentence } from "../problems";
import { systemCode } from "../system-code";
import { visibleText } from "../visible-text";
import type { Command, Tools } from "./command";
import { chosenSite, givenLink, passphraseFromEnv } from "./shared";

/** Où l'enregistrer : dans ce fichier, ou dans ce dossier sous le nom reçu. */
type Place = { to: "file"; path: string; replace: boolean } | { to: "folder"; path: string };
type Destination = Place | { to: "output" };

/** Le secret attend-il encore ? Cette question ne l'ouvre pas. */
async function waitingSecret(server: SecretServer, link: SecretLink, texts: Tools["texts"]): Promise<SecretInfo> {
  const state = await peekSecret(server, link);
  if (state.state === "gone") throw goneFailure(state.reason, texts);
  return state.info;
}

/** Refuse l'endroit où l'on ne pourrait pas écrire : une fois le secret ouvert, il serait trop tard. */
async function checkRoom(path: string, info: SecretInfo, { files, texts }: Tools): Promise<void> {
  const problem = await files.noRoom(path, info.kind === "file" ? info.approxBytes : projectConfig.limits.textMaxBytes);
  if (problem !== null) throw new Failure(EXIT.file, texts.open.noRoom[problem](path));
}

async function mayReplace(path: string, { terminal, texts }: Tools): Promise<boolean> {
  const answer = await terminal.ask(texts.open.askReplace(path));
  return answer !== null && /^(?:o|oui|y|yes)$/i.test(answer.trim());
}

/** Choisit où ira le secret, et s'assure qu'il y tiendra, avant de l'ouvrir. */
async function chooseDestination(info: SecretInfo, { output, force }: Options, tools: Tools): Promise<Destination> {
  const { files, terminal, texts } = tools;
  if (output === "-" || (output === undefined && info.kind === "text")) {
    if (info.kind === "file" && terminal.showsResult) throw new Failure(EXIT.usage, texts.open.notOnScreen);
    return { to: "output" };
  }
  const path = output ?? ".";
  const kind = await files.kind(path);
  if (kind === "folder") {
    if (info.kind === "text") throw new Failure(EXIT.usage, texts.open.nameNeeded);
    await checkRoom(path, info, tools);
    return { to: "folder", path };
  }
  if (kind === "file") {
    if (!force && !(await mayReplace(path, tools))) throw new Failure(EXIT.file, texts.open.taken(path));
    await checkRoom(path, info, tools);
  }
  // « nouveau/ » désigne un dossier, qui n'existe pas.
  if (kind === "nothing") await checkRoom(/[/\\]$/.test(path) ? path : dirname(path), info, tools);
  return { to: "file", path, replace: kind !== "nothing" };
}

async function askPassphrase({ terminal, texts }: Tools): Promise<string> {
  for (;;) {
    const passphrase = await terminal.askHidden(texts.passphrase.ask);
    if (passphrase === null) throw new Failure(EXIT.passphrase, texts.passphrase.nobody);
    if (normalizePassphrase(passphrase) !== "") return passphrase;
    terminal.say(texts.site.open.sealed.problem("passphrase-required", null));
  }
}

/** Pourquoi le secret ne s'est pas ouvert. */
function openingFailure(error: unknown, link: SecretLink, tools: Tools): Failure {
  const { open: texts, site } = tools.texts;
  const { end, sealed } = site.open;
  switch (error instanceof ApiError ? error.code : null) {
    case "bad-token": {
      const { attemptsLeft } = error as ApiError;
      if (attemptsLeft === 0) return goneFailure("attempts", tools.texts);
      if (!link.hasPassphrase) return new Failure(EXIT.damaged, sentence(end({ name: "invalid-link", reason: "refused" })));
      return new Failure(EXIT.passphrase, sealed.problem("bad-passphrase", attemptsLeft));
    }
    // Refusé avant d'arriver au Worker : le secret attend toujours, et ces phrases le disent.
    case "blocked":
      return new Failure(EXIT.refused, sealed.problem("blocked", null));
    case "quota":
      return new Failure(EXIT.refused, sealed.problem("quota", null));
    default:
      return withFate(error, texts.maybeLost, tools);
  }
}

/** Ouvre le secret. Une phrase de passe tapée se redemande, tant qu'il reste des essais. */
async function unlock(unseal: UnsealFn, link: SecretLink, tools: Tools): Promise<UnsealedSecret> {
  if (!link.hasPassphrase) {
    return unseal(null).catch((error: unknown) => {
      throw openingFailure(error, link, tools);
    });
  }
  const fromEnv = passphraseFromEnv(tools);
  for (;;) {
    const passphrase = fromEnv ?? (await askPassphrase(tools));
    try {
      return await unseal(passphrase);
    } catch (error) {
      const failure = openingFailure(error, link, tools);
      if (fromEnv !== null || failure.exit !== EXIT.passphrase) throw failure;
      tools.terminal.say(failure.message);
    }
  }
}

/** Écrit dans ce dossier sous le premier nom libre. */
async function saveBeside(folder: string, name: string, content: Blob, { files }: Tools): Promise<string> {
  for (let count = 0; ; count++) {
    const path = join(folder, numbered(name, count));
    if (await files.save(path, content, false)) return path;
  }
}

async function saveAt(place: Place, name: string, content: Blob, tools: Tools): Promise<string> {
  if (place.to === "folder") return saveBeside(place.path, name, content, tools);
  // La place a pu être prise depuis qu'on l'a regardée : on se met à côté.
  return (await tools.files.save(place.path, content, place.replace)) ? place.path : saveBeside(dirname(place.path), name, content, tools);
}

/** Enregistre un secret qui n'existe plus qu'ici : si la place manque, on en demande une autre. */
async function save(first: Place, name: string, content: Blob, tools: Tools): Promise<string> {
  const { terminal, texts } = tools;
  let place = first;
  for (;;) {
    try {
      return await saveAt(place, name, content, tools);
    } catch (error) {
      const code = systemCode(error);
      if (code === null) throw error;
      const problem = texts.open.notSaved(code);
      const folder = ((await terminal.ask(`${problem} ${texts.open.askFolder}`)) ?? "").trim();
      if (folder === "") throw new Failure(EXIT.file, problem);
      place = { to: "folder", path: folder };
    }
  }
}

async function showText(text: string, { terminal, texts }: Tools): Promise<void> {
  // Dans un tube, le texte exact ; à l'écran, un texte qui ne fait rien d'autre que s'y lire.
  if (!terminal.showsResult) return terminal.result(text);
  const visible = visibleText(text);
  terminal.note(`${texts.site.open.headings.text}\n`);
  await terminal.result(visible.endsWith("\n") ? visible : `${visible}\n`);
  terminal.note("");
  if (visible !== text) terminal.say(texts.open.controls);
}

async function announceFile(path: string, bytes: number, { terminal, texts }: Tools): Promise<void> {
  if (terminal.showsResult) terminal.note(texts.open.saved(bytes));
  await terminal.result(`${path}\n`);
}

/** Rend le secret à la personne ; vrai si le serveur a confirmé avoir effacé sa copie. */
async function deliver(secret: UnsealedSecret, destination: Destination, tools: Tools): Promise<boolean> {
  const { terminal, texts } = tools;
  if (secret.kind === "text") {
    if (destination.to === "output") await showText(secret.text, tools);
    else {
      const content = new Blob([secret.text]);
      await announceFile(await save(destination, basename(destination.path), content, tools), content.size, tools);
    }
    return secret.erased;
  }

  const { header, blob, riskyInside } = await secret.download((received) => terminal.progress(texts.open.progress(received / secret.size)));
  if (destination.to === "output") {
    await terminal.result(blob);
    return secret.received();
  }
  const name = destination.to === "file" ? basename(destination.path) : safeFileName(header.name);
  const path = await save(destination, name, blob, tools);
  // Pas avant : tant que le fichier n'est pas sur le disque, la copie du serveur peut encore servir.
  const erased = await secret.received();
  await announceFile(path, header.size, tools);
  if (destination.to === "folder" && name !== header.name) terminal.say(texts.open.renamed(header.name));
  if (isRiskyFile(header.name)) terminal.say(texts.site.open.file.risky);
  else if (riskyInside !== null) terminal.say(texts.site.open.file.riskyInside(riskyInside));
  return erased;
}

/** L'échec, et ce qu'est devenu le secret, sauf si l'échec le dit déjà. */
function withFate(error: unknown, fate: string, tools: Tools): Failure {
  const failure = explain(error, tools);
  const told = failure.exit === EXIT.interrupted ? false : error instanceof CryptoError || (error instanceof ApiError && error.code === "gone");
  return told ? failure : new Failure(failure.exit, `${failure.message}\n${fate}`);
}

export const open: Command = {
  options: ["output", "force"],
  takes: 1,

  async run({ args, options }, tools) {
    const { connect, terminal, texts } = tools;
    const found = await givenLink(args, tools);
    if (found.kind === "follow") throw new Failure(EXIT.usage, texts.link.onlyFollows);
    const { origin, link } = found;
    const site = chosenSite(undefined, tools);
    if (origin !== site) terminal.say(texts.link.elsewhere(new URL(origin).host, new URL(site).host));

    const server = connect(origin);
    const destination = await chooseDestination(await waitingSecret(server, link, texts), options, tools);
    const secret = await unlock(createUnsealer(server, link), link, tools);
    const erased = await deliver(secret, destination, tools).catch((error: unknown) => {
      throw withFate(error, texts.open.lost, tools);
    });
    const { headings } = texts.site.open;
    terminal.note(erased ? headings.erased : headings.toErase);
    return EXIT.done;
  },
};
