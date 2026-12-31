/**
 * Point d'entrée de l'outil en ligne de commande, et seul lieu d'assemblage : il choisit la langue,
 * relie les commandes au terminal, aux fichiers et au réseau, et rend le code de sortie.
 */
import { setTimeout as delay } from "node:timers/promises";
import { createFormat } from "../client/i18n/format";
import { detectLocale, regionalTag } from "../client/i18n/locale";
import { cliConfig } from "../project/config/index";
import { Http } from "./adapters/http";
import { HttpRequestServer } from "./adapters/http-requests";
import { HttpSecretServer } from "./adapters/http-secrets";
import { NodeFiles } from "./adapters/node-files";
import { NodeTerminal } from "./adapters/node-terminal";
import { EXIT } from "./exit";
import { messagesIn } from "./messages/index";
import { run } from "./run";

/** Le plus ancien Node qui convient, posé par scripts/build-cli.mjs d'après package.json. */
declare const NODE_NEEDED: string;

const { env, versions } = process;
// Tout programme de l'ordinateur peut lire nos arguments, donc un lien et sa clé, tant que la commande tourne : des jours, avec --wait.
process.title = cliConfig.command;

/** Comme tout programme : la première de ces variables qui en dit une, sinon la langue du système. */
function systemLanguage(): string {
  const chosen = env["LC_ALL"] || env["LC_MESSAGES"] || env["LANG"] || new Intl.DateTimeFormat().resolvedOptions().locale;
  // « fr_FR.UTF-8 » : la langue, le pays, puis ce qui n'en dit rien.
  return (chosen.split(".")[0] ?? "").replaceAll("_", "-");
}

/** De quoi arrêter proprement ce qui est en cours : finir d'écrire, rendre le terminal comme on l'a trouvé. */
const STOPPING = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const stopping = new AbortController();
const { signal } = stopping;
let received: (typeof STOPPING)[number] | null = null;
const stop = (name: (typeof STOPPING)[number]) => {
  received = name;
  stopping.abort();
};
// Une seule fois : un second Ctrl+C arrête tout, sans attendre.
for (const name of STOPPING) process.once(name, stop);

const languages = [systemLanguage()];
const locale = detectLocale(languages);
const texts = messagesIn(locale, createFormat(locale, regionalTag(locale, languages)));
const terminal = new NodeTerminal({ signal, interrupt: () => stop("SIGINT") });
const onWaiting = (seconds: number | null, stray: boolean) => {
  if (seconds !== null) terminal.say(stray ? texts.server.waitingBehind(seconds) : texts.server.waitingUpTo(seconds));
};

// npm prévient aussi, à l'installation, mais l'oubli se paie ici d'une erreur que personne ne comprendrait.
if (versions.node.localeCompare(NODE_NEEDED, "en", { numeric: true }) < 0) terminal.say(texts.oldNode(versions.node, NODE_NEEDED));

const exit = await run(process.argv.slice(2), {
  terminal,
  files: new NodeFiles(),
  texts,
  connect(origin) {
    const http = new Http(origin, { signal, onWaiting });
    return { secrets: new HttpSecretServer(http), requests: new HttpRequestServer(http) };
  },
  pause: (ms) => delay(ms, undefined, { signal }),
  env: { passphrase: env[cliConfig.env.passphrase], site: env[cliConfig.env.site] },
  signal,
});

for (const name of STOPPING) process.off(name, stop);
if (received === null) {
  process.exitCode = exit;
  // Le serveur n'a pas confirmé à temps avoir effacé : sa réponse ne doit pas retenir le programme.
  stopping.abort();
} else {
  // Le signal reprend son effet ordinaire, et qui a lancé l'outil voit qu'il a été interrompu.
  await new Promise((resolve) => process.stderr.write("", resolve));
  // Windows n'a pas de signaux : `kill` y finirait par 1, le code d'une panne.
  if (process.platform === "win32") process.exit(EXIT.interrupted);
  process.kill(process.pid, received);
}
