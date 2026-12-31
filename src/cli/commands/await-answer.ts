/** La réponse à une demande de secret : l'attendre, et y trouver le lien du secret déposé. */
import { ApiError } from "../../client/core/http";
import { nextPause } from "../../client/core/repeat";
import { watchProblem } from "../../client/core/watch";
import type { Asking, AskReply } from "../../client/features/ask/usecases/ask-secret";
import { parseLinkFragment, type SecretLink } from "../../crypto";
import { EXIT, Failure } from "../exit";
import { requestGoneFailure, sentence, unrecognized } from "../problems";
import type { Tools } from "./command";

/**
 * Entre deux questions, au plus. L'offre gratuite de Cloudflare compte chaque requête, et une
 * commande peut attendre des jours : 1 440 questions par jour, sur 100 000 pour tout le service.
 * Les jours chargés, le serveur conseille une pause plus longue.
 */
export const LONGEST_PAUSE_MS = 60_000;
const MINUTE_MS = 60_000;

/** Il n'y a plus à attendre. */
type FinalReply = Exclude<AskReply, { state: "waiting" }>;

/** Une panne qui passera, tant que la demande attend : elle expire même si le serveur ne répond plus pour le dire. */
function isPassing(error: unknown, expiresAt: number, signal: AbortSignal): boolean {
  return !signal.aborted && Date.now() < expiresAt && error instanceof ApiError && watchProblem(error) !== "refused";
}

async function finalReply(asking: Asking, expiresAt: number, { pause, signal, terminal, texts }: Tools): Promise<FinalReply> {
  let silent = false;
  let waited = 0;
  let longest = LONGEST_PAUSE_MS;
  /** Le retard que la personne sait déjà possible. */
  let told = LONGEST_PAUSE_MS;
  for (;;) {
    // Jamais au-delà de la fin de la demande : elle s'apprend aussi.
    const atMost = Math.min(longest, Math.max(LONGEST_PAUSE_MS, expiresAt - Date.now()));
    const wait = nextPause(waited, atMost);
    if (wait > told) {
      terminal.say(texts.request.slower(Math.ceil(atMost / MINUTE_MS) * 60));
      told = atMost;
    }
    await pause(wait);
    waited += wait;
    try {
      const reply = await asking.check();
      if (reply.state !== "waiting") return reply;
      longest = Math.max(LONGEST_PAUSE_MS, reply.request.pauseMs);
      silent = false;
    } catch (error) {
      if (!isPassing(error, expiresAt, signal)) throw error;
      // Cette question n'a rien appris : la suivante n'attend pas une longue pause de plus.
      longest = LONGEST_PAUSE_MS;
      if (!silent) terminal.say(texts.server.waiting);
      silent = true;
    }
  }
}

function secretIn(reply: FinalReply, { terminal, texts }: Tools): SecretLink {
  if (reply.state === "gone") throw requestGoneFailure(reply.reason, texts);
  const link = reply.state === "answered" ? parseLinkFragment(reply.secret) : null;
  if (link === null) throw new Failure(EXIT.damaged, sentence(texts.site.ask.end({ name: "unreadable" })));
  const { question, intro } = texts.site.open.answerHelp;
  terminal.note(`${question} ${intro}`);
  return link;
}

/** Le secret déposé en réponse, dès que quelqu'un a répondu à cette demande, qui expire à `expiresAt`. */
export async function awaitAnswer(asking: Asking, expiresAt: number, tools: Tools): Promise<SecretLink> {
  tools.terminal.say(tools.texts.request.waiting);
  return secretIn(await finalReply(asking, expiresAt, tools), tools);
}

/** Le secret déposé en réponse s'il est déjà là ; sinon, `notYet` décide, sachant quand la demande expire. */
export async function currentAnswer(
  asking: Asking,
  notYet: (expiresAt: number) => Promise<SecretLink>,
  tools: Tools,
): Promise<SecretLink> {
  const reply = await asking.check().catch(unrecognized(tools.texts.site.ask.problem("refused")));
  return reply.state === "waiting" ? notYet(reply.request.expiresAt) : secretIn(reply, tools);
}
