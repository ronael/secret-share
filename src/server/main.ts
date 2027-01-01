/**
 * Le service entier sur une machine ordinaire : Node 24, un dossier, et aucun compte nulle part. Le
 * Worker est celui du site officiel ; les pages, au nom de qui l'installe, s'écrivent au démarrage.
 * Mode d'emploi : docs/self-hosting.fr.md.
 */
import { say } from "./language";
import { refuse } from "./log";

// Ce que crée ce programme n'est lisible que par le compte qui le lance.
process.umask(0o077);

/** Le service, si l'on ne demande rien ; les deux autres lui parlent depuis la même machine, pendant qu'il tourne. */
const COMMANDS = new Map<string, () => Promise<unknown>>([
  ["serve", () => import("./serve")],
  ["erase", () => import("./erase")],
  ["health", () => import("./health")],
]);

const [, , name = "serve"] = process.argv;
const run = COMMANDS.get(name) ?? refuse(say(`«\u00a0${name}\u00a0» n'existe pas. Il y a «\u00a0erase\u00a0», pour effacer un lien signalé, et «\u00a0health\u00a0», qui dit si le service répond.`, `There is no "${name}". There is "erase", to erase a reported link, and "health", which tells whether the service answers.`));
await run();
