import { createAsking } from "../../client/features/ask/usecases/ask-secret";
import { createFollowed } from "../../client/features/follow/usecases/follow-secret";
import type { GoneReason } from "../../shared/protocol";
import { secretState } from "../../shared/secret-state";
import { EXIT, EXIT_FOR_GONE, type ExitCode, Failure } from "../exit";
import type { Link } from "../links";
import { closedFailure, requestGoneFailure, sentence, unrecognized } from "../problems";
import type { Command, Tools } from "./command";
import { linkFrom, wantedLink } from "./shared";

type LinkTo<Kind extends Link["kind"]> = Extract<Link, { kind: Kind }>;

/** Un mot pour les scripts, et ce qu'il veut dire. */
interface Standing {
  word: string;
  meaning: string;
}

const endOf = (reason: GoneReason | "unknown", { site }: Tools["texts"]) => sentence(site.follow.end({ name: "gone", reason }));

/** Le lien du secret convient aussi bien que celui de suivi : on n'envoie que son identifiant. */
async function secretStanding({ origin, link }: LinkTo<"secret" | "follow">, { connect, texts }: Tools): Promise<Standing> {
  const state = secretState(await connect(origin).secrets.status(link.id));
  if (state.state === "gone") return { word: state.reason ?? "unknown", meaning: endOf(state.reason ?? "unknown", texts) };
  const { lead, soft } = texts.site.follow.waiting;
  return { word: "waiting", meaning: `${lead} ${soft} ${texts.expires(state.info.expiresAt)}` };
}

/** Pour une demande aussi, seul l'identifiant part au serveur, quel que soit celui de ses deux liens. */
async function requestStanding({ kind, origin, link }: LinkTo<"request" | "owner">, { connect, texts }: Tools): Promise<Standing> {
  const found = await connect(origin).requests.status(link.id);
  if (found.state === "waiting") return { word: "waiting", meaning: texts.request.notYet(found.expiresAt) };
  const word = found.state === "answered" ? "answered" : (found.reason ?? "unknown");
  // Qui a reçu la demande ne lit pas la même chose que qui l'a faite.
  if (kind === "request") return { word, meaning: closedFailure(word, false, texts).message };
  return { word, meaning: word === "answered" ? texts.request.answered : requestGoneFailure(word, texts).message };
}

/** Dit où en est un secret, ou une demande, sans rien changer. */
export const status: Command = {
  options: [],
  takes: 1,

  async run({ args }, tools) {
    const { terminal } = tools;
    const found = await wantedLink(await linkFrom(args, tools), {}, tools);
    const asked = found.kind === "request" || found.kind === "owner";
    const { word, meaning } = await (asked ? requestStanding(found, tools) : secretStanding(found, tools));
    if (terminal.showsResult) terminal.note(meaning);
    await terminal.result(`${word}\n`);
    return EXIT.done;
  },
};

async function eraseSecret({ origin, link }: LinkTo<"follow">, { connect, terminal, texts }: Tools): Promise<ExitCode> {
  const state = await createFollowed(connect(origin).secrets, link)
    .withdraw()
    .catch(unrecognized(texts.site.follow.problem("refused")));
  const reason = state.state === "gone" ? (state.reason ?? "unknown") : "unknown";
  if (reason !== "withdrawn") throw new Failure(EXIT_FOR_GONE[reason], endOf(reason, texts));
  terminal.note(endOf(reason, texts));
  return EXIT.done;
}

async function cancelRequest({ origin, link }: LinkTo<"owner">, { connect, terminal, texts }: Tools): Promise<ExitCode> {
  const reply = await createAsking(connect(origin).requests, origin, link)
    .cancel()
    .catch(unrecognized(texts.site.ask.problem("refused")));
  if (reply.state !== "gone") throw new Failure(EXIT.used, texts.request.tooLate);
  const told = requestGoneFailure(reply.reason, texts);
  if (reply.reason !== "cancelled") throw told;
  terminal.note(told.message);
  return EXIT.done;
}

/** Efface un secret que personne n'a ouvert, ou annule une demande sans réponse. Trop tard, le code de sortie le dit. */
export const erase: Command = {
  options: [],
  takes: 1,

  async run({ args }, tools) {
    const found = await wantedLink(await linkFrom(args, tools), tools.texts.wrongLink.erase, tools);
    return found.kind === "follow" ? eraseSecret(found, tools) : cancelRequest(found, tools);
  },
};
