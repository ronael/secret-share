/** Taper une commande de l'outil : un serveur en mémoire, un terminal de papier, et le vrai disque. */
import { NodeFiles } from "../../../src/cli/adapters/node-files";
import type { Tools } from "../../../src/cli/commands/command";
import { messagesIn } from "../../../src/cli/messages";
import type { Instance } from "../../../src/cli/ports";
import { run } from "../../../src/cli/run";
import { createFormat } from "../../../src/client/i18n/format";
import { projectConfig } from "../../../src/project/config";
import { PaperTerminal } from "./terminal";

export const SITE = `https://${projectConfig.domain}`;
export const texts = messagesIn("en", createFormat("en", "en-GB"));

export interface Situation extends Partial<Pick<Tools, "signal" | "files">> {
  /** Ce que tape la personne à chaque question. */
  answers?: string[];
  piped?: string | Uint8Array;
  showsResult?: boolean;
  /** Plus personne ne lit la sortie standard : « | head », une fois servi. */
  closed?: boolean;
  env?: Partial<Tools["env"]>;
  /** Ce qui se passe pendant la première pause de l'outil, la deuxième… au lieu d'attendre vraiment. */
  meanwhile?: (pause: number, terminal: PaperTerminal) => unknown;
}

/** Tape une commande ; rend son code de sortie, et ce qu'elle a écrit. */
export async function typeOn(instance: Instance, args: string[], { answers, piped, showsResult, closed, env, meanwhile, ...rest }: Situation = {}) {
  const terminal = new PaperTerminal(answers, piped ?? null, showsResult);
  if (closed) terminal.result = () => Promise.reject(Object.assign(new Error("tube fermé"), { code: "EPIPE" }));
  const connected: string[] = [];
  const pauses: number[] = [];
  const { signal = new AbortController().signal } = rest;
  const exit = await run(args, {
    terminal,
    files: new NodeFiles(),
    texts,
    connect(origin) {
      connected.push(origin);
      return instance;
    },
    async pause(ms) {
      pauses.push(ms);
      await meanwhile?.(pauses.length, terminal);
      signal.throwIfAborted();
    },
    env: { passphrase: undefined, site: undefined, ...env },
    signal,
    ...rest,
  });
  return { exit, terminal, connected, pauses, said: terminal.said.join("\n"), link: terminal.output.trim() };
}
