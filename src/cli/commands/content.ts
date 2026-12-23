/** Ce qu'on envoie, tel que le donne la ligne de commande : des fichiers, ou un texte. */
import { filesUsage, tooHeavy } from "../../client/features/create/usage";
import type { SecretContent } from "../../client/features/create/usecases/create-secret";
import { textByteLength } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import { EXIT, Failure } from "../exit";
import type { Tools } from "./command";

const { archiveMaxFiles, textMaxBytes } = projectConfig.limits;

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

/** `why` : ce qu'on dit d'un nom qui n'est celui d'aucun fichier. Il n'est jamais répété : c'est peut-être un secret. */
async function filesToSend(paths: readonly string[], why: string, { files, texts }: Tools): Promise<SecretContent> {
  const refuse = (problem: "too-many-files" | "file-too-large" | "files-too-large", bytes: number) =>
    new Failure(EXIT.refused, texts.site.create.problem(problem, { mode: "file", bytes, fileName: "" }));
  if (paths.length > archiveMaxFiles) throw refuse("too-many-files", 0);

  const kinds = await Promise.all(paths.map((path) => files.kind(path)));
  const unknown = kinds.indexOf("nothing");
  if (unknown >= 0) throw new Failure(EXIT.usage, `${texts.send.noFile(unknown + 1, paths.length)} ${why}`);
  for (const [index, path] of paths.entries()) {
    if (kinds[index] === "folder") throw new Failure(EXIT.usage, texts.send.folder(path));
    if (kinds[index] === "other") throw new Failure(EXIT.usage, texts.send.notRegular(path));
  }

  const chosen = await Promise.all(paths.map((path) => files.read(path)));
  const problem = tooHeavy(chosen);
  if (problem !== null) throw refuse(problem, filesUsage(chosen).bytes);
  return { kind: "files", files: chosen };
}

/** Les fichiers nommés, sinon un texte, lu dans un tube ou demandé sans l'afficher. */
export function contentToSend(paths: readonly string[], unknownFile: string, tools: Tools): Promise<SecretContent> {
  return paths.length === 0 ? textToSend(tools) : filesToSend(paths, unknownFile, tools);
}
