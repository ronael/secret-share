/**
 * Répondre à une demande de secret. Ce qu'on dépose est un secret ordinaire, qui vit de son
 * côté ; la réponse n'en est que le lien, chiffré pour la personne qui l'a demandé.
 */
import { acceptInvitation, answerToken, type Bytes, CryptoError, parseFollowFragment, parseLinkFragment, type RequestLink, sealAnswer } from "../../../../crypto";
import type { RequestGoneReason, SpareKeys } from "../../../../shared/protocol";
import type { AnswerDesk } from "../ports";

/** Pourquoi on ne peut plus répondre. « answered » : quelqu'un l'a déjà fait. « unknown » : aucune trace de la demande. */
export type ClosedReason = "answered" | RequestGoneReason | "unknown";

/** `spares` : ce que la personne qui demande a laissé pour retrouver sa demande par ce même lien. */
export type RequestState =
  | { state: "waiting"; expiresAt: number; spares: SpareKeys }
  | { state: "closed"; reason: ClosedReason; spares: SpareKeys }
  /** La clé que donne le serveur n'est pas celle du lien : quelqu'un d'autre lirait la réponse. */
  | { state: "unsafe" };

/** Le secret qu'on vient de déposer : son lien, et celui qui permet de l'effacer. */
export interface Deposit {
  readonly link: string;
  readonly followLink: string;
}

export interface Answering {
  /** La demande attend-elle encore ? */
  check(): Promise<RequestState>;
  /** Laisse le lien du secret à qui l'a demandé, ou dit pourquoi c'est trop tard ; le secret est alors effacé. */
  deliver(deposit: Deposit): Promise<"delivered" | ClosedReason>;
}

export function createAnswering(desk: AnswerDesk, request: RequestLink): Answering {
  let recipient: Bytes | null = null;
  // Un nouvel essai renvoie les mêmes octets : le serveur reconnaît la réponse qu'il a peut-être déjà.
  // La promesse se garde dès le premier : deux envois qui se croisent, sinon, en feraient deux
  // réponses, et le second, refusé, effacerait le secret que le premier vient de livrer.
  let sealed: { link: string; answer: Promise<string> } | null = null;

  function sealedFor(link: string): Promise<string> {
    if (sealed?.link === link) return sealed.answer;
    const secret = parseLinkFragment(new URL(link).hash);
    if (secret === null || recipient === null) throw new RangeError("Rien à envoyer, ou personne à qui l'envoyer");
    sealed = { link, answer: sealAnswer(request, recipient, secret) };
    return sealed.answer;
  }

  /** Personne ne lira ce secret : autant ne pas le laisser attendre. S'il reste, il expirera. */
  async function discard(followLink: string): Promise<void> {
    const follow = parseFollowFragment(new URL(followLink).hash);
    if (follow !== null) await desk.withdraw(follow.id, follow.token).catch(() => undefined);
  }

  return {
    async check() {
      const found = await desk.status(request.id);
      if (found.state === "gone") return { state: "closed", reason: found.reason ?? "unknown", spares: {} };
      if (found.state === "answered") return { state: "closed", reason: "answered", spares: found };
      try {
        recipient = await acceptInvitation(request.requestKey, found.invitation);
      } catch (error) {
        if (error instanceof CryptoError) return { state: "unsafe" };
        throw error;
      }
      return { state: "waiting", expiresAt: found.expiresAt, spares: found };
    },

    async deliver({ link, followLink }) {
      const { token } = await answerToken(request.requestKey);
      const reply = await desk.answer(request.id, { token, answer: await sealedFor(link) });
      if (reply.state === "answered") return "delivered";
      await discard(followLink);
      return reply.state === "taken" ? "answered" : (reply.reason ?? "unknown");
    },
  };
}
