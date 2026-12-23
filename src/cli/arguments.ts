/**
 * La ligne de commande, découpée. Ce qui n'y est pas à sa place n'est pas répété : c'est peut-être
 * un secret, et les journaux gardent ce que dit un programme.
 */
import { parseArgs } from "node:util";
import { EXIT, Failure } from "./exit";
import type { Messages } from "./messages/index";

export const OPTIONS = {
  expires: { type: "string", short: "e" },
  passphrase: { type: "boolean", short: "p" },
  site: { type: "string" },
  output: { type: "string", short: "o" },
  force: { type: "boolean", short: "f" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "V" },
} as const;

export type OptionName = keyof typeof OPTIONS;
export type Options = { [Name in OptionName]?: (typeof OPTIONS)[Name]["type"] extends "string" ? string : true };

export interface CommandLine {
  command: string | null;
  /** Ce que prend la commande : un fichier, un lien. */
  argument: string | null;
  options: Options;
}

type Token = NonNullable<ReturnType<typeof parseArgs>["tokens"]>[number];
type OptionToken = Extract<Token, { kind: "option" }>;

/** Une commande mal écrite : ce qui n'allait pas, et où trouver les autres. */
export function mistyped(problem: string, { seeHelp }: Messages): Failure {
  return new Failure(EXIT.usage, `${problem} ${seeHelp}`);
}

function isKnown(name: string): name is OptionName {
  return Object.hasOwn(OPTIONS, name);
}

function readOption({ name, rawName, value, inlineValue }: OptionToken, texts: Messages): Options {
  if (!isKnown(name)) throw mistyped(texts.unknownOption(/^--?[a-z-]+$/i.test(rawName) ? rawName : null), texts);
  if (OPTIONS[name].type === "boolean") {
    if (value === undefined) return { [name]: true };
    throw new Failure(EXIT.usage, name === "passphrase" ? texts.passphrase.inArgument : texts.noValue(rawName));
  }
  // « -o --force » : il manque le nom, plutôt qu'un fichier nommé « --force ».
  if (value === undefined || value === "" || (!inlineValue && /^-./.test(value))) throw new Failure(EXIT.usage, texts.valueMissing(rawName));
  return { [name]: value };
}

export function parseCommandLine(args: readonly string[], texts: Messages): CommandLine {
  const { tokens } = parseArgs({ args: [...args], options: OPTIONS, strict: false, allowPositionals: true, tokens: true });
  const given = tokens.filter((token) => token.kind === "option");
  const asked = given.find(({ name }) => name === "help" || name === "version");
  // L'aide répond toujours, même à une commande mal écrite.
  if (asked !== undefined) return { command: null, argument: null, options: { [asked.name]: true } };

  const options: Options = Object.assign({}, ...given.map((token) => readOption(token, texts)));
  const [command = null, argument = null, ...others] = tokens.filter((token) => token.kind === "positional").map(({ value }) => value);
  if (others.length > 0) {
    // « -p motdepasse fichier » : l'erreur la plus naturelle, et la plus gênante.
    throw options.passphrase ? new Failure(EXIT.usage, texts.passphrase.inArgument) : mistyped(texts.tooMany, texts);
  }
  return { command, argument, options };
}
