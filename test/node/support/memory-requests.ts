/**
 * Les demandes de secret du serveur en mémoire : comme celles du Worker sur ce qui compte pour
 * le navigateur, soit une seule réponse, l'empreinte des jetons, et rien que du chiffré.
 */
import { ApiError } from "../../../src/client/core/http";
import type { AnswerDesk } from "../../../src/client/features/answer/ports";
import type { RequestKeeper, SpareKeeper } from "../../../src/client/features/ask/ports";
import { projectConfig } from "../../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../../src/shared/base64url";
import {
  type AnswerRequest,
  type AnswerResponse,
  type CancelResponse,
  type CollectResponse,
  type CreatedResponse,
  type NewRequestRequest,
  newSecretId,
  type RequestGoneReason,
  type RequestStatusResponse,
  type SpareKeyRequest,
  type SpareKeyResponse,
  type SpareKeys,
  type UnlockResponse,
} from "../../../src/shared/protocol";
import { expectOnly, type MemorySecretServer } from "./memory-server";

interface StoredRequest extends NewRequestRequest {
  answer: string | null;
  expiresAt: number;
  gone: RequestGoneReason | null;
  passkey: string | null;
  /** Sans double, ses essais sont épuisés. */
  passphrase: { spareKey: string | null; tokenHash: string; attemptsLeft: number } | null;
  /** Les essais qui restaient à chaque phrase déjà déposée, sous l'empreinte de son jeton. */
  attempts: Map<string, number>;
}

/** Ce que tout le monde voit des moyens de revenir : le double de la phrase, lui, ne sort que contre son jeton. */
function waysOf({ passkey, passphrase }: StoredRequest): SpareKeys {
  return { ...(passkey === null ? {} : { passkey }), ...(passphrase === null ? {} : { passphrase: passphrase.spareKey !== null }) };
}

async function sha256(text: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", fromBase64Url(text))));
}

export class MemoryRequestServer implements RequestKeeper, SpareKeeper, AnswerDesk {
  readonly requests = new Map<string, StoredRequest>();
  /** Fait échouer les prochains appels comme une connexion coupée. */
  offline = false;
  /** Traite la prochaine demande de cette sorte, mais perd sa réponse en route. */
  loseNext: "answer" | "cancel" | null = null;
  /** Combien de fois on lui a demandé quelque chose. */
  calls = 0;
  /** La plus longue pause qu'il conseille à qui attend une réponse, comme un jour chargé. */
  pauseSeconds: unknown = undefined;

  /** `secrets` : là où sont déposés les secrets des réponses. */
  constructor(private readonly secrets: MemorySecretServer) {}

  private reached(): void {
    this.calls += 1;
    if (this.offline) throw new ApiError("network", 0);
  }

  private reply<T>(request: "answer" | "cancel", response: T): T {
    if (this.loseNext !== request) return response;
    this.loseNext = null;
    throw new ApiError("network", 0);
  }

  /** La demande si elle est encore là, ou ce que le serveur en dit. */
  private found(id: string): StoredRequest | { state: "gone"; reason?: RequestGoneReason } {
    const request = this.requests.get(id);
    if (request === undefined) return { state: "gone" };
    return request.gone === null ? request : { state: "gone", reason: request.gone };
  }

  async create(request: NewRequestRequest): Promise<CreatedResponse> {
    expectOnly(request, "ownerHash", "answerHash", "invitation", "keyring");
    this.reached();
    const id = newSecretId();
    const expiresAt = Date.now() + projectConfig.limits.requestSeconds * 1000;
    this.requests.set(id, { ...request, answer: null, expiresAt, gone: null, passkey: null, passphrase: null, attempts: new Map() });
    return { id, expiresAt };
  }

  async status(id: string): Promise<RequestStatusResponse> {
    this.reached();
    const request = this.found(id);
    if ("state" in request) return request;
    const { answer, expiresAt, invitation } = request;
    return answer === null ? { state: "waiting", expiresAt, invitation, ...waysOf(request) } : { state: "answered", ...waysOf(request) };
  }

  async answer(id: string, sent: AnswerRequest): Promise<AnswerResponse | { state: "taken" }> {
    expectOnly(sent, "token", "answer");
    this.reached();
    const { token, answer } = sent;
    const request = this.found(id);
    if ("state" in request) return request;
    if ((await sha256(token)) !== request.answerHash) throw new ApiError("bad-token", 403);
    if (request.answer !== null && request.answer !== answer) return { state: "taken" };
    request.answer = answer;
    return this.reply("answer", { state: "answered" });
  }

  async collect(id: string, token: string): Promise<CollectResponse> {
    this.reached();
    const request = this.found(id);
    if ("state" in request) return request;
    if ((await sha256(token)) !== request.ownerHash) throw new ApiError("bad-token", 403);
    const { answer, ...common } = { answer: request.answer, expiresAt: request.expiresAt, keyring: request.keyring, ...waysOf(request) };
    return answer === null ? { state: "waiting", ...common, pauseSeconds: this.pauseSeconds as number } : { state: "answered", ...common, answer };
  }

  async keepSpareKey(id: string, spare: SpareKeyRequest): Promise<SpareKeyResponse> {
    expectOnly(spare, "token", "kind", "spareKey", ...(spare.kind === "passphrase" ? ["tokenHash"] : []));
    this.reached();
    const request = this.found(id);
    if ("state" in request) return request;
    if ((await sha256(spare.token)) !== request.ownerHash) throw new ApiError("bad-token", 403);
    const { spareKey } = spare;
    if (spare.kind === "passkey") request.passkey = spareKey;
    else {
      // Une phrase qui revient, même après une autre, ne regagne aucun essai ; une fois bloquée, elle ne revient pas.
      const { passphrase, attempts } = request;
      if (passphrase !== null) attempts.set(passphrase.tokenHash, passphrase.attemptsLeft);
      const attemptsLeft = attempts.get(spare.tokenHash) ?? projectConfig.limits.openAttempts;
      if (attemptsLeft === 0) throw new ApiError("conflict", 409);
      request.passphrase = { spareKey, tokenHash: spare.tokenHash, attemptsLeft };
    }
    return { state: "kept" };
  }

  async unlock(id: string, token: string): Promise<UnlockResponse | { state: "wrong"; attemptsLeft: number }> {
    this.reached();
    const request = this.found(id);
    if ("state" in request) return request;
    const { passphrase } = request;
    if (passphrase === null || passphrase.spareKey === null) return { state: "wrong", attemptsLeft: 0 };
    if ((await sha256(token)) === passphrase.tokenHash) return { state: "unlocked", spareKey: passphrase.spareKey };
    passphrase.attemptsLeft -= 1;
    if (passphrase.attemptsLeft === 0) passphrase.spareKey = null;
    return { state: "wrong", attemptsLeft: passphrase.attemptsLeft };
  }

  async cancel(id: string, token: string): Promise<CancelResponse> {
    this.reached();
    const request = this.found(id);
    if ("state" in request) return request;
    if ((await sha256(token)) !== request.ownerHash) throw new ApiError("bad-token", 403);
    if (request.answer !== null) return this.reply("cancel", { state: "answered" });
    request.gone = "cancelled";
    return this.reply("cancel", { state: "gone", reason: "cancelled" });
  }

  withdraw(id: string, followToken: string): Promise<unknown> {
    return this.secrets.withdraw(id, followToken);
  }

  /** L'échéance est passée. */
  expire(id: string): void {
    const request = this.requests.get(id);
    if (request !== undefined) request.gone = "expired";
  }
}
