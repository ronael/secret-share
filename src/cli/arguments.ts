/**
 * La ligne de commande, découpée. Ce qui n'y est pas à sa place n'est pas répété : c'est peut-être
 * un secret, et les journaux gardent ce que dit un programme.
 */
// Un Node trop ancien n'a pas `parseArgs` : importée par son nom, elle empêcherait l'outil de démarrer et de le dire.
import util from "node:util";
import { EXIT, Failure } from "./exit";
import type { Messages } from "./messages/index";

export const OPTIONS = {
  expires: { type: "string", short: "e" },
  passphrase: { type: "boolean", short: "p" },
  site: { type: "string" },
  output: { type: "string", short: "o" },
  force: { type: "boolean", short: "f" },
  wait: { type: "boolean", short: "w" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "V" },
} as const;

export type OptionName = keyof typeof OPTIONS;
export type Options = { [Name in OptionName]?: (typeof OPTIONS)[Name]["type"] extends "string" ? string : true };

export interface CommandLine {
  command: string | null;
  /** Ce que prend la commande, dans l'ordre : des fichiers, un lien. */
  args: readonly string[];
  options: Options;
}

type Token = NonNullable<ReturnType<typeof util.parseArgs>["tokens"]>[number];
type OptionToken = Extract<Token, { kind: "option" }>;

/** « -pmotdepasse » : d'autres outils prennent ainsi un mot de passe. Seul « -pe 1h » réunit ici deux options. */
const GLUED_PASSPHRASE = /^-p(?!e(?:\d+[hd])?$)./;

/** Une commande mal écrite : ce qui n'allait pas, et où trouver les autres. */
export function mistyped(problem: string, { seeHelp }: Messages): Failure {
  return new Failure(EXIT.usage, `${problem} ${seeHelp}`);
}

function isKnown(name: string): name is OptionName {
  return Object.hasOwn(OPTIONS, name);
}

/** Le début d'une option (« --expire »), le seul mot inconnu qui se répète : tout autre peut être un secret. */
function isCutShort(rawName: string): boolean {
  return Object.keys(OPTIONS).some((name) => `--${name}`.startsWith(rawName));
}

function readOption({ name, rawName, value, inlineValue }: OptionToken, texts: Messages): Options {
  if (!isKnown(name)) throw mistyped(texts.unknownOption(isCutShort(rawName) ? rawName : null), texts);
  if (OPTIONS[name].type === "boolean") {
    if (value === undefined) return { [name]: true };
    throw new Failure(EXIT.usage, name === "passphrase" ? texts.passphrase.inArgument : texts.noValue(rawName));
  }
  // « -o --force » : il manque le nom, plutôt qu'un fichier nommé « --force ».
  if (value === undefined || value === "" || (!inlineValue && /^-./.test(value))) throw new Failure(EXIT.usage, texts.valueMissing(rawName));
  return { [name]: value };
}

export function parseCommandLine(typed: readonly string[], texts: Messages): CommandLine {
  const { tokens } = util.parseArgs({ args: [...typed], options: OPTIONS, strict: false, allowPositionals: true, tokens: true });
  const given = tokens.filter((token) => token.kind === "option");
  // Avant l'aide, que le « h » de « -phunter2 » demanderait.
  if (given.some(({ index }) => GLUED_PASSPHRASE.test(typed[index] ?? ""))) throw new Failure(EXIT.usage, texts.passphrase.inArgument);
  const asked = given.find(({ name }) => name === "help" || name === "version");
  // L'aide répond toujours, même à une commande mal écrite.
  if (asked !== undefined) return { command: null, args: [], options: { [asked.name]: true } };

  const options: Options = Object.assign({}, ...given.map((token) => readOption(token, texts)));
  const [command = null, ...args] = tokens.filter((token) => token.kind === "positional").map(({ value }) => value);
  return { command, args, options };
}
