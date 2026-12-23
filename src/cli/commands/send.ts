import { isShortPassphrase } from "../../client/features/create/problems";
import { suggestPassphrase } from "../../client/features/create/passphrase";
import { type CreatedSecret, createSecret, type SecretContent } from "../../client/features/create/usecases/create-secret";
import { ApiError } from "../../client/core/http";
import { normalizePassphrase, textByteLength } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import { EXIT, Failure } from "../exit";
import { DEFAULT_TTL, TTL_SECONDS } from "../ttl";
import type { Command, Tools } from "./command";
import { chosenSite, passphraseFromEnv } from "./shared";

const { fileMaxBytes, textMaxBytes } = projectConfig.limits;

/**
 * `echo` et la plupart des commandes finissent leur réponse par un retour à la ligne, qui ne fait
 * pas partie d'un mot de passe. Un texte de plusieurs lignes, lui, part tel quel.
 */
function withoutFinalBreak(text: string): string {
  const line = text.replace(/\r?\n$/, "");
  return line.includes("\n") ? text : line;
}

function decode(bytes: Uint8Array, texts: Tools["texts"]): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Failure(EXIT.usage, `${texts.send.notText} ${texts.send.asFile}`);
  }
}

async function textToSend({ terminal, texts }: Tools): Promise<SecretContent> {
  const tooLong = () => new Failure(EXIT.refused, `${texts.site.create.problem("text-too-long", { mode: "text", bytes: 0, fileName: "" })} ${texts.send.asFile}`);
  // De quoi voir qu'il est trop long, retour à la ligne final compris, sans tout lire.
  const most = textMaxBytes + 3;
  const piped = await terminal.input(most);
  if (piped?.length === most) throw tooLong();
  const text = withoutFinalBreak(piped === null ? ((await terminal.askHidden(texts.send.ask)) ?? "") : decode(piped, texts));
  if (text === "") throw new Failure(EXIT.usage, texts.send.empty);
  if (textByteLength(text) > textMaxBytes) throw tooLong();
  // Tapé sans rien voir : son nombre de caractères dit au moins s'il est entier.
  if (piped === null) terminal.note(texts.send.got(Array.from(text).length));
  return { kind: "text", text };
}

async function fileToSend(path: string, { files, texts }: Tools): Promise<SecretContent> {
  const refusals = { nothing: texts.send.noFile, folder: texts.send.folder, other: texts.send.notRegular };
  const kind = await files.kind(path);
  if (kind !== "file") throw new Failure(EXIT.usage, refusals[kind]);
  const file = await files.read(path);
  if (file.size > fileMaxBytes) throw new Failure(EXIT.refused, texts.site.create.problem("file-too-large", { mode: "file", bytes: file.size, fileName: file.name }));
  return { kind: "files", files: [file] };
}

interface Chosen {
  passphrase: string;
  /** Tirée au hasard : la personne ne l'a pas encore vue. */
  suggested: boolean;
}

async function choosePassphrase({ terminal, texts }: Tools): Promise<Chosen> {
  for (;;) {
    const passphrase = await terminal.askHidden(texts.passphrase.choose);
    if (passphrase === null) throw new Failure(EXIT.passphrase, texts.passphrase.nobody);
    if (normalizePassphrase(passphrase) === "") return { passphrase: suggestPassphrase(), suggested: true };
    if (isShortPassphrase(passphrase)) terminal.say(texts.site.create.composer.passphraseShort);
    const again = await terminal.askHidden(texts.passphrase.again);
    if (again !== null && normalizePassphrase(again) === normalizePassphrase(passphrase)) return { passphrase, suggested: false };
    terminal.say(texts.passphrase.different);
  }
}

/** Les limites que seule la création rencontre se disent selon ce qu'on envoyait. */
function creationFailure(error: unknown, { kind }: SecretContent, { texts }: Tools): unknown {
  if (!(error instanceof ApiError) || (error.code !== "rate-limited" && error.code !== "daily-limit")) return error;
  return new Failure(EXIT.refused, texts.site.create.problem(error.code, { mode: kind === "text" ? "text" : "file", bytes: 0, fileName: "" }));
}

/** Le lien seul sur la sortie standard ; le reste à côté, pour qui l'envoie. */
async function announce(created: CreatedSecret, chosen: Chosen | null, { terminal, texts }: Tools): Promise<void> {
  if (terminal.showsResult) terminal.note(`${texts.send.link}\n`);
  await terminal.result(`${created.link}\n`);
  if (terminal.showsResult) terminal.note("");
  if (chosen !== null) terminal.say((chosen.suggested ? `${texts.passphrase.suggested(chosen.passphrase)}\n` : "") + texts.passphrase.apart);
  terminal.say(`${texts.send.follow}\n${created.followLink}`);
  terminal.note(texts.expires(created.expiresAt));
}

export const send: Command = {
  options: ["expires", "passphrase", "site"],

  async run({ argument, options }, tools) {
    const { connect, signal, terminal, texts } = tools;
    const origin = chosenSite(options.site, tools);
    const ttlSeconds = TTL_SECONDS.get(options.expires ?? DEFAULT_TTL);
    if (ttlSeconds === undefined) throw new Failure(EXIT.usage, texts.badExpiry);
    const fromEnv = passphraseFromEnv(tools);

    const content = argument === null ? await textToSend(tools) : await fileToSend(argument, tools);
    const chosen = options.passphrase && fromEnv === null ? await choosePassphrase(tools) : null;
    const created = await createSecret(connect(origin), content, {
      ttlSeconds,
      passphrase: fromEnv ?? chosen?.passphrase ?? null,
      origin,
      archiveName: texts.site.create.composer.file.archiveName,
      signal,
      onProgress: content.kind === "files" ? (fraction) => terminal.progress(texts.send.progress(fraction)) : undefined,
    }).catch((error: unknown) => {
      throw creationFailure(error, content, tools);
    });
    await announce(created, chosen, tools);
    return EXIT.done;
  },
};
