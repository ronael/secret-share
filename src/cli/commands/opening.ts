/** Ouvrir un secret et le rendre à la personne : à l'écran, dans un tube, ou dans un fichier. */
import { basename, dirname, join } from "node:path";
import { ApiError } from "../../client/core/http";
import { createUnsealer, peekSecret, type UnsealedSecret, type UnsealFn } from "../../client/features/open/usecases/open-secret";
import { warningFor } from "../../client/features/open/warning";
import { CryptoError, normalizePassphrase, type SecretLink } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import type { SecretInfo } from "../../shared/secret-state";
import type { Options } from "../arguments";
import { EXIT, type ExitCode, Failure } from "../exit";
import { numbered, plainFileName, safeFileName } from "../file-names";
import type { SecretServer } from "../ports";
import { explain, goneFailure, sentence } from "../problems";
import { systemCode } from "../system-code";
import { visibleText } from "../visible-text";
import type { Tools } from "./command";
import { passphraseFromEnv } from "./shared";

/** Où l'enregistrer : dans ce fichier, ou dans ce dossier sous le nom reçu. */
type Place =
  | { to: "file"; path: string; replace: boolean; room: string | null }
  | { to: "folder"; path: string; room: string };
type Destination = Place | { to: "output" };

/** Ce que répond un disque à un nom dont il ne veut pas : un caractère qu'il ne connaît pas encore, trop de lettres. */
const NAME_REFUSED: ReadonlySet<string> = new Set(["EILSEQ", "EINVAL", "ENAMETOOLONG"]);

/** Un secret ouvert, et où le mettre. */
export interface Opened {
  readonly secret: UnsealedSecret;
  readonly destination: Destination;
}

/** `room` : le dossier ou le fichier où il doit rester de la place ; null pour un tube, qui n'en prend pas. */
async function checkRoom({ path, room }: Place, bytes: number, { files, texts }: Tools): Promise<void> {
  const where = room ?? path;
  const problem = await files.noRoom(where, bytes);
  if (problem !== null) throw new Failure(EXIT.file, texts.open.noRoom[problem](where));
}

async function mayReplace(path: string, { terminal, texts }: Tools): Promise<boolean> {
  const answer = await terminal.ask(texts.open.askReplace(path));
  return answer !== null && /^(?:o|oui|y|yes)$/i.test(answer.trim());
}

/** L'endroit que désigne --output, s'il est libre ou cédé ; null si la personne n'en désigne pas. */
async function placeAt({ output, force }: Options, tools: Tools): Promise<Place | null> {
  if (output === undefined || output === "-") return null;
  switch (await tools.files.kind(output)) {
    case "folder":
      return { to: "folder", path: output, room: output };
    case "file":
      if (!force && !(await mayReplace(output, tools))) throw new Failure(EXIT.file, tools.texts.open.taken(output));
      return { to: "file", path: output, replace: true, room: output };
    case "other":
      return { to: "file", path: output, replace: true, room: null };
    case "nothing": {
      // « nouveau/ » désigne un dossier, qui n'existe pas ; « notes.txt/nouveau » en suppose un, qui est un fichier.
      const folder = /[/\\]$/.test(output) ? output : dirname(output);
      if ((await tools.files.kind(folder)) !== "folder") throw new Failure(EXIT.file, tools.texts.open.noRoom.missing(folder));
      return { to: "file", path: output, replace: false, room: folder };
    }
  }
}

/** Où ira ce secret-là, maintenant qu'on sait ce que c'est, et s'il y tient. */
async function destinationFor(info: SecretInfo, chosen: Place | null, { output }: Options, tools: Tools): Promise<Destination> {
  const { terminal, texts } = tools;
  if (chosen === null && (output === "-" || info.kind === "text")) {
    if (info.kind === "file" && terminal.showsResult) throw new Failure(EXIT.usage, texts.open.notOnScreen);
    return { to: "output" };
  }
  const place = chosen ?? ({ to: "folder", path: ".", room: "." } satisfies Place);
  if (place.to === "folder" && info.kind === "text") throw new Failure(EXIT.usage, texts.open.nameNeeded);
  await checkRoom(place, info.kind === "file" ? info.approxBytes : projectConfig.limits.textMaxBytes, tools);
  return place;
}

async function askPassphrase({ terminal, texts }: Tools): Promise<string> {
  for (;;) {
    const passphrase = await terminal.askHidden(texts.passphrase.ask);
    if (passphrase === null) throw new Failure(EXIT.passphrase, texts.passphrase.nobody);
    if (normalizePassphrase(passphrase) !== "") return passphrase;
    terminal.say(texts.site.open.sealed.passphraseProblem("passphrase-required", null));
  }
}

/** Pourquoi le secret ne s'est pas ouvert. `expiresAt` : son échéance. */
function openingFailure(error: unknown, link: SecretLink, expiresAt: number, tools: Tools): Failure {
  const { open: texts, site } = tools.texts;
  const { end, sealed } = site.open;
  const code = error instanceof ApiError ? error.code : null;
  switch (code) {
    case "bad-token": {
      const { attemptsLeft } = error as ApiError;
      if (attemptsLeft === 0) return goneFailure("attempts", tools.texts);
      if (!link.hasPassphrase) return new Failure(EXIT.damaged, sentence(end({ name: "invalid-link", reason: "refused" })));
      return new Failure(EXIT.passphrase, sealed.passphraseProblem("bad-passphrase", attemptsLeft));
    }
    // Refusé avant d'arriver au Worker : rien n'a été ouvert, et ces phrases le disent.
    case "throttled":
    case "blocked":
    case "quota":
      return new Failure(EXIT.refused, sealed.serviceProblem(code, expiresAt, false));
    default:
      return withFate(error, texts.maybeLost, tools);
  }
}

/** Ouvre le secret. Une phrase de passe tapée se redemande, tant qu'il reste des essais. */
async function unlock(unseal: UnsealFn, link: SecretLink, expiresAt: number, tools: Tools): Promise<UnsealedSecret> {
  if (!link.hasPassphrase) {
    return unseal(null).catch((error: unknown) => {
      throw openingFailure(error, link, expiresAt, tools);
    });
  }
  const fromEnv = passphraseFromEnv(tools);
  for (;;) {
    const passphrase = fromEnv ?? (await askPassphrase(tools));
    try {
      return await unseal(passphrase);
    } catch (error) {
      const failure = openingFailure(error, link, expiresAt, tools);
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
  const folder = place.to === "folder" ? place.path : dirname(place.path);
  try {
    // La place a pu être prise depuis qu'on l'a regardée : on se met à côté.
    if (place.to === "file" && (await tools.files.save(place.path, content, place.replace))) return place.path;
    return await saveBeside(folder, name, content, tools);
  } catch (error) {
    if (place.room === null || !NAME_REFUSED.has(systemCode(error) ?? "")) throw error;
    return saveBeside(folder, plainFileName(name), content, tools);
  }
}

/** Enregistre un secret qui n'existe plus qu'ici : si la place manque, on en demande une autre. */
async function save(first: Place, name: string, content: Blob, tools: Tools): Promise<string> {
  const { files, terminal, texts } = tools;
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
      const path = files.typed(folder);
      place = { to: "folder", path, room: path };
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

/** Un échec venu une fois le secret enregistré : rien n'est perdu, et il dit où. */
class SavedFailure extends Failure {}

async function announceFile(path: string, bytes: number, tools: Tools): Promise<void> {
  const { files, terminal, texts } = tools;
  if (terminal.showsResult) terminal.note(texts.open.saved(bytes));
  await terminal.result(`${path}\n`).catch((error: unknown) => {
    const { exit, message } = explain(error, tools);
    throw new SavedFailure(exit, `${message}\n${texts.open.kept(path)}`);
  });
  if (await files.exposed(path)) terminal.say(texts.open.exposed);
}

/** Rend le secret à la personne ; vrai si le serveur a confirmé avoir effacé sa copie. */
async function deliver({ secret, destination }: Opened, tools: Tools): Promise<boolean> {
  const { terminal, texts } = tools;
  if (secret.kind === "text") {
    if (destination.to === "output") await showText(secret.text, tools);
    else {
      const content = new Blob([secret.text]);
      await announceFile(await save(destination, basename(destination.path), content, tools), content.size, tools);
    }
    return secret.erased;
  }

  const { header, blob, inside } = await secret.download((received) => terminal.progress(texts.open.progress(received / secret.size)));
  if (destination.to === "output") {
    await terminal.result(blob);
    return secret.received();
  }
  const name = destination.to === "file" ? basename(destination.path) : safeFileName(header.name);
  const path = await save(destination, name, blob, tools);
  // Pas avant : tant que le fichier n'est pas sur le disque, la copie du serveur peut encore servir.
  const erased = await secret.received();
  await announceFile(path, header.size, tools);
  if (destination.to === "folder" && basename(path) !== header.name) terminal.say(texts.open.renamed(header.name));
  const warning = warningFor(header.name, inside, texts.site.open.file);
  if (warning !== null) terminal.say(warning);
  return erased;
}

/** L'échec, et ce qu'est devenu le secret, sauf si l'échec le dit déjà. */
function withFate(error: unknown, fate: string, tools: Tools): Failure {
  if (error instanceof SavedFailure) return error;
  const failure = explain(error, tools);
  const told = failure.exit === EXIT.interrupted ? false : error instanceof CryptoError || (error instanceof ApiError && error.code === "gone");
  return told ? failure : new Failure(failure.exit, `${failure.message}\n${fate}`);
}

/**
 * Les mêmes outils, pour ouvrir la réponse à sa propre demande : s'il n'y a plus rien à ouvrir, les textes
 * disent de refaire une demande, et non de réclamer un lien que personne n'a envoyé.
 */
export function forAnswer(tools: Tools): Tools {
  const { site } = tools.texts;
  return { ...tools, texts: { ...tools.texts, site: { ...site, open: { ...site.open, end: site.open.answerEnd } } } };
}

export interface Opening {
  /**
   * Regarde l'endroit que la personne désigne, et lui demande au besoin de le céder. À faire avant
   * une longue attente : au retour, personne ne serait peut-être là pour répondre.
   */
  prepare(): Promise<void>;
  /** Ouvre ce secret, une fois sûr qu'il attend et que l'endroit convient. */
  unseal(server: SecretServer, link: SecretLink): Promise<Opened>;
  /** Le rend à la personne. Il n'existe plus qu'ici. */
  handOver(opened: Opened): Promise<ExitCode>;
}

export function createOpening(options: Options, tools: Tools): Opening {
  const { terminal, texts } = tools;
  let place: Promise<Place | null> | null = null;
  /** On ne demande qu'une fois s'il faut remplacer un fichier. */
  const chosenPlace = () => (place ??= placeAt(options, tools));

  return {
    async prepare() {
      const chosen = await chosenPlace();
      if (chosen !== null) await checkRoom(chosen, 0, tools);
    },

    async unseal(server, link) {
      // Cette question n'ouvre pas le secret.
      const state = await peekSecret(server, link);
      if (state.state === "gone") throw goneFailure(state.reason, texts);
      const destination = await destinationFor(state.info, await chosenPlace(), options, tools);
      const secret = await unlock(createUnsealer(server, link), link, state.info.expiresAt, tools);
      // La destination vaut pour ce qui était annoncé : un fichier donné pour un texte irait tel quel à l'écran, et agirait sur lui.
      if (secret.kind !== state.info.kind) throw new CryptoError("corrupt", "Le serveur avait annoncé autre chose");
      return { secret, destination };
    },

    async handOver(opened) {
      const erased = await deliver(opened, tools).catch((error: unknown) => {
        throw withFate(error, texts.open.lost, tools);
      });
      const { headings } = texts.site.open;
      terminal.note(erased ? headings.erased : headings.toErase);
      return EXIT.done;
    },
  };
}
