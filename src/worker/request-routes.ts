/** Les demandes de secret, telles que la page les adresse au Worker ; request-desk.ts les garde. */
import { toBase64Url } from "../shared/base64url";
import { ANSWER_BYTES, INVITATION_BYTES, KEYRING_BYTES, SPARE_KEY_BYTES } from "../shared/layout";
import {
  type AnswerResponse,
  type CancelResponse,
  type CollectResponse,
  type CreatedResponse,
  type NewRequestRequest,
  newSecretId,
  type RequestGoneReason,
  type RequestStatusResponse,
  type SpareKey,
  type SpareKeyResponse,
  type UnlockResponse,
} from "../shared/protocol";
import { binaryField, errorResponse, HttpError, jsonResponse, readJson, tokenField } from "./http";
import { box } from "./objects";

/** Des données chiffrées de cette taille exacte : le serveur ne garde rien d'autre pour personne. */
function sealedField(body: unknown, name: string, size: number): string {
  const bytes = binaryField(body, name);
  if (bytes.byteLength !== size) throw new HttpError("invalid-request");
  return toBase64Url(bytes);
}

/** Des tailles fixes, et rien de lisible. */
export function readNewRequest(body: unknown): NewRequestRequest {
  return {
    ownerHash: tokenField(body, "ownerHash"),
    answerHash: tokenField(body, "answerHash"),
    invitation: sealedField(body, "invitation", INVITATION_BYTES),
    keyring: sealedField(body, "keyring", KEYRING_BYTES),
  };
}

export async function createRequest(env: Env, input: NewRequestRequest): Promise<Response> {
  const id = newSecretId();
  const expiresAt = await box(env, id).createRequest(input);
  if (expiresAt === null) throw new HttpError("conflict");
  return jsonResponse({ id, expiresAt } satisfies CreatedResponse, 201);
}

/** Une demande qui n'est plus là : un état, pas une erreur, comme pour un secret. */
function gone(reason: RequestGoneReason | null): Response {
  return jsonResponse((reason === null ? { state: "gone" } : { state: "gone", reason }) satisfies AnswerResponse);
}

export async function requestStatus(env: Env, id: string): Promise<Response> {
  const result = await box(env, id).requestStatus();
  if (result.status === "gone") return gone(result.reason);
  const { status: state, ...rest } = result;
  return jsonResponse({ state, ...rest } as RequestStatusResponse);
}

export async function answerRequest(request: Request, env: Env, id: string): Promise<Response> {
  const body = await readJson(request);
  const result = await box(env, id).answerRequest(tokenField(body, "token"), sealedField(body, "answer", ANSWER_BYTES));
  if (result.status === "gone") return gone(result.reason);
  if (result.status !== "answered") return errorResponse(result.status);
  return jsonResponse({ state: "answered" } satisfies AnswerResponse);
}

/** `waitingPause` : ce qu'on conseille à qui attend. La question ne se pose plus quand la réponse est là. */
export async function collectAnswer(request: Request, env: Env, id: string, waitingPause: () => Promise<number | null>): Promise<Response> {
  const result = await box(env, id).collectAnswer(tokenField(await readJson(request), "token"));
  if (result.status === "gone") return gone(result.reason);
  if (result.status === "bad-token") return errorResponse("bad-token");
  const { status: state, ...rest } = result;
  const pauseSeconds = state === "waiting" ? await waitingPause() : null;
  return jsonResponse({ state, ...rest, ...(pauseSeconds === null ? {} : { pauseSeconds }) } as CollectResponse);
}

function readSpareKey(body: unknown): SpareKey {
  const { kind } = (body ?? {}) as { kind?: unknown };
  const spareKey = sealedField(body, "spareKey", SPARE_KEY_BYTES);
  if (kind === "passkey") return { kind, spareKey };
  if (kind === "passphrase") return { kind, spareKey, tokenHash: tokenField(body, "tokenHash") };
  throw new HttpError("invalid-request");
}

export async function keepSpareKey(request: Request, env: Env, id: string): Promise<Response> {
  const body = await readJson(request);
  const result = await box(env, id).keepSpareKey(tokenField(body, "token"), readSpareKey(body));
  if (result.status === "gone") return gone(result.reason);
  if (result.status !== "kept") return errorResponse(result.status);
  return jsonResponse({ state: "kept" } satisfies SpareKeyResponse);
}

export async function unlockRequest(request: Request, env: Env, id: string): Promise<Response> {
  const result = await box(env, id).unlockRequest(tokenField(await readJson(request), "token"));
  if (result.status === "gone") return gone(result.reason);
  if (result.status === "bad-token") return errorResponse("bad-token", { attemptsLeft: result.attemptsLeft });
  return jsonResponse({ state: "unlocked", spareKey: result.spareKey } satisfies UnlockResponse);
}

export async function cancelRequest(request: Request, env: Env, id: string): Promise<Response> {
  const result = await box(env, id).cancelRequest(tokenField(await readJson(request), "token"));
  if (result.status === "gone") return gone(result.reason);
  if (result.status === "bad-token") return errorResponse("bad-token");
  return jsonResponse({ state: "answered" } satisfies CancelResponse);
}
