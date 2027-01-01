/** La commande qui efface un lien signalé : `node dist/server/main.mjs erase`. Comment elle parle au service : erasures.ts. */
import { once } from "node:events";
import { readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as delay } from "node:timers/promises";
import { projectConfig } from "../project/config/index";
import { findReported } from "../shared/reported";
import { erasuresIn, type Outcome, readErasure, WAIT_MS } from "./erasures";
import { unlessMissing } from "./files";
import { say } from "./language";
import { refuse, tell } from "./log";
import { options } from "./options";

const { data } = options;
const folder = erasuresIn(data);
const KEPT_DAYS = projectConfig.limits.tombstoneSeconds / (24 * 60 * 60);

/** Ce que doit en savoir la personne qui a demandé. */
const MEANING: Readonly<Record<Outcome, string>> = {
  secret: say("Effacé sans avoir été lu\u00a0: ce lien ne mène plus à rien.", "Erased without being read: this link now leads nowhere."),
  request: say(
    "Demande effacée\u00a0: plus personne ne peut y répondre. Un secret déjà envoyé en réponse peut encore s'ouvrir.",
    "Request erased: nobody can answer it any more. A secret already sent as an answer can still be opened.",
  ),
  opened: say("Trop tard, il a déjà été ouvert. Personne d'autre ne peut plus le lire.", "Too late, it has already been opened. Nobody else can read it."),
  gone: say("Rien à faire, ce lien ne mène déjà plus à rien.", "Nothing to do, this link already leads nowhere."),
  unknown: say(
    `Aucun secret ni aucune demande à ce lien\u00a0: il vient d'un autre site, ou tout a disparu depuis plus de ${KEPT_DAYS}\u00a0jours.`,
    `No secret or request at this link: it comes from another site, or everything disappeared more than ${KEPT_DAYS} days ago.`,
  ),
};

/** Le lien, demandé à l'écran : donné en argument, il resterait, avec sa clé, dans l'historique du terminal. "" si rien ne vient. */
async function askForLink(): Promise<string> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const closed = once(prompt, "close").then(() => "");
  const answer = await Promise.race([prompt.question(say("Collez le lien signalé\u00a0: ", "Paste the reported link: ")), closed]);
  prompt.close();
  return answer;
}

/** La réponse du service à cet identifiant ; null s'il ne répond pas à temps. */
async function answerTo(id: string): Promise<Outcome | null> {
  for (const until = Date.now() + WAIT_MS; Date.now() < until; await delay(100)) {
    for (const name of await readdir(folder)) {
      const found = readErasure(name);
      if (found?.id !== id || found.outcome === null) continue;
      await rm(join(folder, name), { force: true });
      return found.outcome;
    }
  }
  return null;
}

// L'identifiant seul : la clé du lien s'oublie ici.
const reported = findReported(await askForLink());
if (reported === null) refuse(say("Aucun lien de ce genre dans ce texte.", "No such link in this text."));
const left = await unlessMissing(writeFile(join(folder, reported.id), "").then(() => true));
if (left === null) refuse(say(`Aucun service ne se sert de ${data}. Cette commande demande le même DATA_DIR que lui.`, `No service uses ${data}. This command needs the same DATA_DIR as the service.`));
const outcome = await answerTo(reported.id);
if (outcome === null) refuse(say("Le service ne répond pas. S'il est arrêté, il effacera ce lien en démarrant.", "The service does not answer. If it is stopped, it will erase this link when it starts."));
tell(MEANING[outcome]);
