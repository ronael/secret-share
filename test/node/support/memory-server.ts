/**
 * Serveur en mémoire qui se comporte comme le Worker sur ce qui compte pour le
 * navigateur : identifiant tiré ici, lecture unique, essais limités, empreinte du
 * jeton, tailles de morceaux. Il ne voit, comme le vrai, que des données chiffrées.
 */
import { expect } from "vitest";
import { ApiError } from "../../../src/client/core/http";
import type { SecretUploader } from "../../../src/client/features/create/ports";
import type { SecretFollower } from "../../../src/client/features/follow/ports";
import type { SecretFetcher } from "../../../src/client/features/open/ports";
import { projectConfig } from "../../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../../src/shared/base64url";
import { expectedPartBytes, isValidFileCiphertextSize, isValidTextCiphertextSize } from "../../../src/shared/layout";
import {
  type CreatedResponse,
  type GoneReason,
  type NewFileRequest,
  type NewTextRequest,
  newSecretId,
  type OpenResponse,
  type StartedFileResponse,
  type StatusResponse,
} from "../../../src/shared/protocol";

interface StoredSecret {
  kind: "text" | "file";
  tokenHash: string;
  followHash: string;
  state: "uploading" | "ready" | "opened" | "gone";
  attemptsLeft: number;
  /** Les jetons faux déjà comptés, chacun avec celui de la page qui l'a donné. */
  refused: Set<string>;
  ttlSeconds: number;
  expiresAt: number;
  ciphertext: Uint8Array;
  size: number;
  partCount: number;
  parts: Map<number, Uint8Array>;
  /** Jeton de la page qui l'a ouvert, tant qu'elle n'a pas confirmé l'avoir reçu. */
  readerToken: string | null;
  goneReason: GoneReason | null;
}

async function sha256(text: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", fromBase64Url(text))));
}

/**
 * Le vrai serveur ignore un champ qu'il ne connaît pas : une clé, un nom ou une taille exacte partirait ainsi
 * sans que rien ne le montre. Ici, le test échoue, quoi que la page fasse ensuite de la réponse.
 */
export function expectOnly(request: object, ...fields: string[]): void {
  const others = Object.keys(request).filter((field) => !fields.includes(field));
  expect.soft(others, "champs que la page envoie, et que le serveur n'attend pas").toEqual([]);
}

export class MemorySecretServer implements SecretUploader, SecretFetcher, SecretFollower {
  readonly secrets = new Map<string, StoredSecret>();
  /** Coupe la connexion au milieu du prochain téléchargement. */
  failNextDownload = false;
  /** Fait échouer les prochains appels comme une connexion coupée. */
  offline = false;
  /** Traite la prochaine demande de cette sorte, mais perd sa réponse en route. */
  loseNextAnswer: "open" | "received" | "withdraw" | null = null;

  private check(): void {
    if (this.offline) throw new ApiError("network", 0);
  }

  private answer<T>(request: "open" | "received" | "withdraw", response: T): T {
    if (this.loseNextAnswer !== request) return response;
    this.loseNextAnswer = null;
    throw new ApiError("network", 0);
  }

  async createText(request: NewTextRequest): Promise<CreatedResponse> {
    expectOnly(request, "tokenHash", "followHash", "ttlSeconds", "ciphertext");
    this.check();
    const ciphertext = fromBase64Url(request.ciphertext);
    if (!isValidTextCiphertextSize(ciphertext.length)) throw new ApiError("invalid-request", 400);
    const id = newSecretId();
    this.secrets.set(id, {
      kind: "text",
      tokenHash: request.tokenHash,
      followHash: request.followHash,
      state: "ready",
      attemptsLeft: projectConfig.limits.openAttempts,
      refused: new Set(),
      ttlSeconds: request.ttlSeconds,
      expiresAt: Date.now() + request.ttlSeconds * 1000,
      ciphertext,
      size: ciphertext.length,
      partCount: 0,
      parts: new Map(),
      readerToken: null,
      goneReason: null,
    });
    return { id, expiresAt: Date.now() + request.ttlSeconds * 1000 };
  }

  async startFile(request: NewFileRequest): Promise<StartedFileResponse> {
    expectOnly(request, "tokenHash", "followHash", "ttlSeconds", "size", "partCount");
    this.check();
    if (!isValidFileCiphertextSize(request.size)) throw new ApiError("invalid-request", 400);
    const id = newSecretId();
    this.secrets.set(id, {
      kind: "file",
      tokenHash: request.tokenHash,
      followHash: request.followHash,
      state: "uploading",
      attemptsLeft: projectConfig.limits.openAttempts,
      refused: new Set(),
      ttlSeconds: request.ttlSeconds,
      expiresAt: Date.now() + request.ttlSeconds * 1000,
      ciphertext: new Uint8Array(0),
      size: request.size,
      partCount: request.partCount,
      parts: new Map(),
      readerToken: null,
      goneReason: null,
    });
    return { id };
  }

  async uploadPart(id: string, partNumber: number, bytes: Uint8Array): Promise<void> {
    this.check();
    const secret = this.secrets.get(id);
    if (secret?.state !== "uploading") throw new ApiError("gone", 404);
    if (bytes.length !== expectedPartBytes(secret.size, partNumber)) throw new ApiError("invalid-request", 400);
    secret.parts.set(partNumber, bytes.slice());
  }

  async completeFile(id: string): Promise<CreatedResponse> {
    this.check();
    const secret = this.secrets.get(id);
    if (secret?.state !== "uploading") throw new ApiError("gone", 404);
    const ordered: Uint8Array[] = [];
    for (let part = 1; part <= secret.partCount; part++) {
      const bytes = secret.parts.get(part);
      if (bytes === undefined) throw new ApiError("conflict", 409);
      ordered.push(bytes);
    }
    secret.ciphertext = new Uint8Array(ordered.reduce((sum, bytes) => sum + bytes.length, 0));
    let offset = 0;
    for (const bytes of ordered) {
      secret.ciphertext.set(bytes, offset);
      offset += bytes.length;
    }
    secret.state = "ready";
    secret.expiresAt = Date.now() + secret.ttlSeconds * 1000;
    return { id, expiresAt: secret.expiresAt };
  }

  /** Comme le Worker : « gone », avec la raison quand elle est connue. */
  private gone(secret: StoredSecret | undefined, readerToken: string | null = null): ApiError {
    const opened = secret?.state === "opened" ? "opened" : (secret?.goneReason ?? null);
    const own = readerToken !== null && secret?.readerToken === readerToken;
    return new ApiError("gone", 404, null, own ? "unreceived" : opened);
  }

  private destroy(secret: StoredSecret, reason: GoneReason): void {
    secret.state = "gone";
    secret.goneReason = reason;
    secret.ciphertext = new Uint8Array(0);
  }

  /** Le délai pour recevoir un secret ouvert est passé. */
  expireOpened(id: string): void {
    const secret = this.secrets.get(id);
    if (secret?.state === "opened") this.destroy(secret, "opened");
  }

  async status(id: string): Promise<StatusResponse> {
    this.check();
    const secret = this.secrets.get(id);
    if (secret?.state !== "ready") {
      const { reason } = this.gone(secret);
      return reason === null ? { state: "gone" } : { state: "gone", reason };
    }
    return { state: "sealed", kind: secret.kind, expiresAt: secret.expiresAt, size: secret.kind === "file" ? secret.size : null };
  }

  async withdraw(id: string, followToken: string): Promise<StatusResponse> {
    this.check();
    const secret = this.secrets.get(id);
    if (secret?.state === "ready") {
      if ((await sha256(followToken)) !== secret.followHash) throw new ApiError("bad-token", 403);
      this.destroy(secret, "withdrawn");
    }
    return this.answer("withdraw", await this.status(id));
  }

  /** L'échéance est passée sans que personne ne l'ait ouvert. */
  expire(id: string): void {
    const secret = this.secrets.get(id);
    if (secret?.state === "ready") this.destroy(secret, "expired");
  }

  private openedBy(id: string, readerToken: string): StoredSecret | null {
    const secret = this.secrets.get(id);
    return secret?.state === "opened" && secret.readerToken === readerToken ? secret : null;
  }

  async open(id: string, token: string, readerToken: string): Promise<OpenResponse> {
    this.check();
    const secret = this.secrets.get(id);
    if (secret === undefined || (secret.state !== "ready" && this.openedBy(id, readerToken) === null)) throw this.gone(secret, readerToken);
    if ((await sha256(token)) !== secret.tokenHash) {
      // Redonné par la même page, qui n'avait pas eu la réponse, il est déjà compté.
      const guess = `${readerToken} ${token}`;
      if (!secret.refused.has(guess)) secret.attemptsLeft -= 1;
      secret.refused.add(guess);
      if (secret.attemptsLeft <= 0) this.destroy(secret, secret.state === "opened" ? "opened" : "attempts");
      throw this.answer("open", new ApiError("bad-token", 403, secret.attemptsLeft));
    }
    // Des essais neufs à la page qui vient de l'ouvrir : elle peut avoir à redonner sa phrase après une coupure.
    if (secret.state === "ready") {
      secret.attemptsLeft = projectConfig.limits.openAttempts;
      secret.refused.clear();
    }
    secret.state = "opened";
    secret.readerToken = readerToken;
    return this.answer("open", secret.kind === "text" ? { kind: "text", ciphertext: toBase64Url(secret.ciphertext) } : { kind: "file", size: secret.size });
  }

  async download(id: string, readerToken: string, _size: number, onChunk: (chunk: Uint8Array) => Promise<void>): Promise<void> {
    this.check();
    const secret = this.openedBy(id, readerToken);
    if (secret === null) throw this.gone(this.secrets.get(id), readerToken);
    const failAt = this.failNextDownload ? Math.floor(secret.ciphertext.length / 2) : Number.POSITIVE_INFINITY;
    this.failNextDownload = false;
    for (let offset = 0; offset < secret.ciphertext.length; offset += 100_000) {
      if (offset >= failAt) throw new ApiError("network", 0);
      await onChunk(secret.ciphertext.subarray(offset, offset + 100_000));
    }
  }

  async received(id: string, readerToken: string): Promise<boolean> {
    this.check();
    const secret = this.openedBy(id, readerToken);
    if (secret !== null) {
      this.destroy(secret, "opened");
      secret.readerToken = null;
    }
    return this.answer("received", secret !== null);
  }
}
