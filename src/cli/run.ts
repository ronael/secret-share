import { COMMIT } from "../client/core/commit";
import { cliConfig } from "../project/config/index";
import { mistyped, type OptionName, parseCommandLine } from "./arguments";
import type { Tools } from "./commands/command";
import { COMMANDS } from "./commands/index";
import { EXIT, type ExitCode, Failure } from "./exit";
import { explain } from "./problems";

/** « readonce 0.1.0 (1a2b3c4) » : le commit d'où vient ce fichier, quand la construction le connaît. */
const VERSION = [cliConfig.command, cliConfig.version, ...(COMMIT === null ? [] : [`(${COMMIT.slice(0, 7)})`])].join(" ");

async function follow(args: readonly string[], tools: Tools): Promise<ExitCode> {
  const { terminal, texts } = tools;
  const line = parseCommandLine(args, texts);
  if (line.options.help || line.options.version) {
    await terminal.result(`${line.options.help ? texts.help : VERSION}\n`);
    return EXIT.done;
  }
  if (line.command === null) throw new Failure(EXIT.usage, texts.help);
  const command = COMMANDS.get(line.command);
  if (command === undefined) throw mistyped(texts.unknownCommand([...COMMANDS.keys()].join(", ")), texts);
  if (line.args.length > command.takes) {
    // « open -p motdepasse '<lien>' » : l'argument de trop est sans doute la phrase de passe.
    throw line.options.passphrase ? new Failure(EXIT.usage, texts.passphrase.inArgument) : mistyped(texts.tooMany(command.takes), texts);
  }
  const foreign = (Object.keys(line.options) as OptionName[]).find((name) => !command.options.includes(name));
  if (foreign !== undefined) throw mistyped(texts.unknownOption(`--${foreign}`), texts);
  return command.run(line, tools);
}

/** Exécute une ligne de commande, de bout en bout : aucun échec n'en sort autrement que par son code. */
export async function run(args: readonly string[], tools: Tools): Promise<ExitCode> {
  try {
    return await follow(args, tools);
  } catch (error) {
    const { exit, message } = explain(error, tools);
    tools.terminal.say(message);
    return exit;
  }
}
