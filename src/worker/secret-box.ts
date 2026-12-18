/**
 * Un Durable Object par secret : il garde l'état et décide seul qui peut lire.
 *
 * Il ne stocke jamais le contenu (qui vit chiffré dans R2) ni aucune clé :
 * seulement l'empreinte du jeton d'ouverture, des tailles et des échéances.
 * Après destruction, il ne reste qu'une pierre tombale « gone » qui empêche de
 * recréer un secret sous le même identifiant.
 *
 * Concurrence : un appel peut s'intercaler pendant une attente réseau (R2).
 * Chaque transition est donc écrite avant toute attente de ce type, et les
 * calculs asynchrones (empreintes) sont faits avant de lire l'état.
 */
import { DurableObject } from "cloudflare:workers";
import { projectConfig } from "../project/config/index";
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import { expectedPartBytes } from "../shared/layout";
import type { GoneReason } from "../shared/protocol";

/** Objets R2 à effacer, et envoi multipart à abandonner s'il y en a un. */
interface Cleanup {
  readonly key: string;
  readonly uploadId: string | null;
}

type SecretRecord =
  | { state: "creating"; kind: "text"; key: string; deadline: number }
  | {
      state: "uploading" | "completing";
      kind: "file";
      key: string;
      tokenHash: string;
      ttlSeconds: number;
      size: number;
      partCount: number;
      /** Null le temps que R2 ouvre l'envoi multipart. */
      uploadId: string | null;
      /** Numéro de morceau → etag renvoyé par R2. */
      parts: Record<string, string>;
      deadline: number;
    }
  | {
      state: "ready";
      kind: "text" | "file";
      key: string;
      tokenHash: string;
      size: number;
      attemptsLeft: number;
      deadline: number;
    }
  | { state: "opening"; kind: "text"; key: string; deadline: number }
  | { state: "downloading"; kind: "file"; key: string; downloadTokenHash: string; size: number; deadline: number }
  | { state: "gone"; cleanup: Cleanup | null; reason?: GoneReason | null };

export type CreateResult = { status: "created"; expiresAt: number | null } | { status: "conflict" };
/** Plus de secret ; la raison est null quand elle est inconnue (aucun secret à cette adresse). */
export type Gone = { status: "gone"; reason: GoneReason | null };
export type OpenResult =
  | { status: "text"; ciphertext: string }
  | { status: "file"; size: number; downloadToken: string }
  | { status: "bad-token"; attemptsLeft: number }
  | Gone;
export type PartResult =
  | { status: "ok"; key: string; uploadId: string; expectedBytes: number }
  | { status: "gone" }
  | { status: "invalid" };
export type CompleteResult =
  | { status: "created"; expiresAt: number }
  | { status: "gone" }
  | { status: "incomplete" }
  | { status: "invalid" };
export type DownloadResult = { status: "ok"; key: string; size: number } | Gone;
export type StatusResult =
  | { status: "sealed"; kind: "text" | "file"; expiresAt: number; size: number | null }
  | Gone;

export interface NewTextInput {
  readonly id: string;
  readonly tokenHash: string;
  readonly ttlSeconds: number;
  readonly ciphertext: Uint8Array;
}

export interface NewFileInput {
  readonly id: string;
  readonly tokenHash: string;
  readonly ttlSeconds: number;
  readonly size: number;
  readonly partCount: number;
}

/** Délai avant une nouvelle tentative de nettoyage de R2. */
const CLEANUP_RETRY_MS = 60 * 1000;
/** Délai pour déposer un texte chiffré dans R2. */
const CREATE_WINDOW_MS = 5 * 60 * 1000;

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function sameBytes(left: Uint8Array<ArrayBuffer>, right: Uint8Array<ArrayBuffer>): boolean {
  return left.byteLength === right.byteLength && crypto.subtle.timingSafeEqual(left, right);
}

/** À l'échéance : expiré s'il attendait encore, ouvert s'il l'était déjà ; rien à dire d'un envoi inachevé. */
function reasonAtDeadline(record: Exclude<SecretRecord, { state: "gone" }>): GoneReason | null {
  if (record.state === "ready") return "expired";
  if (record.state === "opening" || record.state === "downloading") return "opened";
  return null;
}

export class SecretBox extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS secret (slot INTEGER PRIMARY KEY CHECK (slot = 1), record TEXT NOT NULL)",
    );
  }

  // --- Création ------------------------------------------------------------

  async createText(input: NewTextInput): Promise<CreateResult> {
    if (this.load() !== null) return { status: "conflict" };
    const key = projectConfig.storage.textPrefix + input.id;
    const deadline = Date.now() + CREATE_WINDOW_MS;
    this.save({ state: "creating", kind: "text", key, deadline });
    await this.ctx.storage.setAlarm(deadline);
    try {
      await this.env.BLOBS.put(key, input.ciphertext);
    } catch (error) {
      await this.destroy({ key, uploadId: null });
      throw error;
    }
    // L'échéance a pu passer pendant l'envoi : l'alarme a alors déjà tout effacé.
    if (this.load()?.state !== "creating") {
      await this.destroy({ key, uploadId: null });
      return { status: "conflict" };
    }
    const expiresAt = Date.now() + input.ttlSeconds * 1000;
    this.save({
      state: "ready",
      kind: "text",
      key,
      tokenHash: input.tokenHash,
      size: input.ciphertext.byteLength,
      attemptsLeft: projectConfig.limits.openAttempts,
      deadline: expiresAt,
    });
    await this.ctx.storage.setAlarm(expiresAt);
    return { status: "created", expiresAt };
  }

  async createFile(input: NewFileInput): Promise<CreateResult> {
    if (this.load() !== null) return { status: "conflict" };
    const key = projectConfig.storage.filePrefix + input.id;
    const deadline = Date.now() + projectConfig.limits.uploadWindowSeconds * 1000;
    const record = {
      state: "uploading" as const,
      kind: "file" as const,
      key,
      tokenHash: input.tokenHash,
      ttlSeconds: input.ttlSeconds,
      size: input.size,
      partCount: input.partCount,
      uploadId: null,
      parts: {},
      deadline,
    };
    this.save(record);
    await this.ctx.storage.setAlarm(deadline);
    let uploadId: string;
    try {
      uploadId = (await this.env.BLOBS.createMultipartUpload(key)).uploadId;
    } catch (error) {
      await this.destroy({ key, uploadId: null });
      throw error;
    }
    if (this.load()?.state !== "uploading") {
      await this.destroy({ key, uploadId });
      return { status: "conflict" };
    }
    this.save({ ...record, uploadId });
    return { status: "created", expiresAt: null };
  }

  /** Autorise l'envoi du morceau `partNumber` et donne sa taille attendue. */
  async beginPart(partNumber: number): Promise<PartResult> {
    const record = this.load();
    if (record?.state !== "uploading" || record.uploadId === null) return { status: "gone" };
    if (Date.now() >= record.deadline) {
      await this.destroy(this.cleanupFor(record));
      return { status: "gone" };
    }
    const expectedBytes = expectedPartBytes(record.size, partNumber);
    if (expectedBytes === null) return { status: "invalid" };
    return { status: "ok", key: record.key, uploadId: record.uploadId, expectedBytes };
  }

  async recordPart(partNumber: number, etag: string): Promise<{ status: "ok" | "gone" }> {
    const record = this.load();
    if (record?.state !== "uploading") return { status: "gone" };
    this.save({ ...record, parts: { ...record.parts, [String(partNumber)]: etag } });
    return { status: "ok" };
  }

  async completeFile(): Promise<CompleteResult> {
    const record = this.load();
    if (record?.state !== "uploading" || record.uploadId === null) return { status: "gone" };
    if (Date.now() >= record.deadline) {
      await this.destroy(this.cleanupFor(record));
      return { status: "gone" };
    }
    const parts: R2UploadedPart[] = [];
    for (let partNumber = 1; partNumber <= record.partCount; partNumber++) {
      const etag = record.parts[String(partNumber)];
      if (etag === undefined) return { status: "incomplete" };
      parts.push({ partNumber, etag });
    }
    this.save({ ...record, state: "completing" });
    let object: R2Object;
    try {
      object = await this.env.BLOBS.resumeMultipartUpload(record.key, record.uploadId).complete(parts);
    } catch (error) {
      if (this.load()?.state === "completing") this.save(record);
      throw error;
    }
    if (this.load()?.state !== "completing") {
      await this.destroy({ key: record.key, uploadId: null });
      return { status: "gone" };
    }
    if (object.size !== record.size) {
      await this.destroy({ key: record.key, uploadId: null });
      return { status: "invalid" };
    }
    const expiresAt = Date.now() + record.ttlSeconds * 1000;
    this.save({
      state: "ready",
      kind: "file",
      key: record.key,
      tokenHash: record.tokenHash,
      size: record.size,
      attemptsLeft: projectConfig.limits.openAttempts,
      deadline: expiresAt,
    });
    await this.ctx.storage.setAlarm(expiresAt);
    return { status: "created", expiresAt };
  }

  // --- Ouverture -------------------------------------------------------------

  /** Lecture seule : ne consomme ni le secret ni ses essais, et n'efface rien. */
  async status(): Promise<StatusResult> {
    const record = this.load();
    if (record?.state !== "ready" || Date.now() >= record.deadline) return this.gone(record);
    return { status: "sealed", kind: record.kind, expiresAt: record.deadline, size: record.kind === "file" ? record.size : null };
  }

  async open(token: string): Promise<OpenResult> {
    // Calculs asynchrones d'abord : ensuite, lecture et transition sans interruption.
    const presented = await sha256(fromBase64Url(token));
    const downloadToken = crypto.getRandomValues(new Uint8Array(32));
    const downloadTokenHash = await sha256(downloadToken);

    const record = this.load();
    if (record?.state !== "ready") return this.gone(record);
    if (Date.now() >= record.deadline) {
      await this.destroy(this.cleanupFor(record), "expired");
      return { status: "gone", reason: "expired" };
    }

    if (!sameBytes(presented, fromBase64Url(record.tokenHash))) {
      const attemptsLeft = record.attemptsLeft - 1;
      if (attemptsLeft <= 0) {
        await this.destroy(this.cleanupFor(record), "attempts");
      } else {
        this.save({ ...record, attemptsLeft });
      }
      return { status: "bad-token", attemptsLeft: Math.max(attemptsLeft, 0) };
    }

    if (record.kind === "file") {
      const deadline = Math.min(record.deadline, Date.now() + projectConfig.limits.downloadWindowSeconds * 1000);
      this.save({
        state: "downloading",
        kind: "file",
        key: record.key,
        downloadTokenHash: toBase64Url(downloadTokenHash),
        size: record.size,
        deadline,
      });
      await this.ctx.storage.setAlarm(deadline);
      return { status: "file", size: record.size, downloadToken: toBase64Url(downloadToken) };
    }

    // Texte : on le marque « en cours d'ouverture » avant d'aller le chercher,
    // pour qu'une seconde ouverture simultanée le trouve déjà pris.
    this.save({ state: "opening", kind: "text", key: record.key, deadline: record.deadline });
    let ciphertext: Uint8Array;
    try {
      const object = await this.env.BLOBS.get(record.key);
      if (object === null) {
        await this.destroy(this.cleanupFor(record));
        return { status: "gone", reason: null };
      }
      ciphertext = new Uint8Array(await object.arrayBuffer());
    } catch (error) {
      if (this.load()?.state === "opening") this.save(record);
      throw error;
    }
    await this.destroy(this.cleanupFor(record), "opened");
    return { status: "text", ciphertext: toBase64Url(ciphertext) };
  }

  async authorizeDownload(downloadToken: string): Promise<DownloadResult> {
    const presented = await sha256(fromBase64Url(downloadToken));
    const record = this.load();
    if (record?.state !== "downloading") return this.gone(record);
    if (Date.now() >= record.deadline) {
      await this.destroy(this.cleanupFor(record), "opened");
      return { status: "gone", reason: "opened" };
    }
    // Un autre jeton : le secret a été ouvert, mais pas par celui qui le présente.
    if (!sameBytes(presented, fromBase64Url(record.downloadTokenHash))) return { status: "gone", reason: "opened" };
    return { status: "ok", key: record.key, size: record.size };
  }

  /** Appelé par le Worker quand le fichier chiffré a été transmis en entier. */
  async finishDownload(downloadToken: string): Promise<void> {
    const presented = await sha256(fromBase64Url(downloadToken));
    const record = this.load();
    if (record?.state !== "downloading") return;
    if (!sameBytes(presented, fromBase64Url(record.downloadTokenHash))) return;
    await this.destroy(this.cleanupFor(record), "opened");
  }

  // --- Échéances ----------------------------------------------------------

  override async alarm(): Promise<void> {
    const record = this.load();
    if (record === null) return;
    if (record.state === "gone") {
      if (record.cleanup !== null) {
        await this.runCleanup(record.cleanup);
        this.save({ ...record, cleanup: null });
      }
      return;
    }
    if (Date.now() < record.deadline) {
      await this.ctx.storage.setAlarm(record.deadline);
      return;
    }
    await this.destroy(this.cleanupFor(record), reasonAtDeadline(record));
  }

  // --- Interne -------------------------------------------------------------

  /** Pourquoi le secret n'est plus là, sans rien modifier. */
  private gone(record: SecretRecord | null): Gone {
    if (record === null) return { status: "gone", reason: null };
    if (record.state === "gone") return { status: "gone", reason: record.reason ?? null };
    return { status: "gone", reason: reasonAtDeadline(record) };
  }

  private cleanupFor(record: Exclude<SecretRecord, { state: "gone" }>): Cleanup {
    const uploadId = record.state === "uploading" || record.state === "completing" ? record.uploadId : null;
    return { key: record.key, uploadId };
  }

  /**
   * Efface le secret : la pierre tombale est écrite d'abord, puis R2 est nettoyé.
   * Si R2 ne répond pas, l'alarme réessaie ; la règle de cycle de vie du bucket
   * reste le dernier filet. La pierre tombale ne garde que la raison.
   */
  private async destroy(cleanup: Cleanup, reason: GoneReason | null = null): Promise<void> {
    this.save({ state: "gone", cleanup, reason });
    await this.ctx.storage.setAlarm(Date.now() + CLEANUP_RETRY_MS);
    try {
      await this.runCleanup(cleanup);
    } catch {
      return;
    }
    this.save({ state: "gone", cleanup: null, reason });
    await this.ctx.storage.deleteAlarm();
  }

  private async runCleanup(cleanup: Cleanup): Promise<void> {
    if (cleanup.uploadId !== null) {
      try {
        await this.env.BLOBS.resumeMultipartUpload(cleanup.key, cleanup.uploadId).abort();
      } catch {
        // Envoi déjà terminé ou abandonné : l'effacement ci-dessous suffit.
      }
    }
    await this.env.BLOBS.delete(cleanup.key);
  }

  private load(): SecretRecord | null {
    const row = this.ctx.storage.sql.exec<{ record: string }>("SELECT record FROM secret WHERE slot = 1").toArray()[0];
    return row === undefined ? null : (JSON.parse(row.record) as SecretRecord);
  }

  private save(record: SecretRecord): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO secret (slot, record) VALUES (1, ?) ON CONFLICT (slot) DO UPDATE SET record = excluded.record",
      JSON.stringify(record),
    );
  }
}
