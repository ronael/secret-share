import type { CommandLine, OptionName } from "../arguments";
import type { ExitCode } from "../exit";
import type { Messages } from "../messages/index";
import type { Files, SecretServer, Terminal } from "../ports";

export interface Tools {
  terminal: Terminal;
  files: Files;
  texts: Messages;
  /** Le serveur de l'instance à cette adresse. */
  connect(origin: string): SecretServer;
  /** Les variables d'environnement que lit l'outil. */
  env: { passphrase: string | undefined; site: string | undefined };
  /** Ctrl+C. */
  signal: AbortSignal;
}

/** Une commande est un fichier de ce dossier, et une ligne dans `index.ts`. */
export interface Command {
  options: readonly OptionName[];
  /** Combien d'arguments elle prend, au plus. */
  takes: number;
  run(line: CommandLine, tools: Tools): Promise<ExitCode>;
}
