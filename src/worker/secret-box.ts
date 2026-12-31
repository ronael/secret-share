/**
 * Un Durable Object par secret, ou par demande de secret (request-desk.ts) : il garde l'état et
 * décide seul qui peut lire.
 *
 * Il ne stocke jamais le contenu (qui vit chiffré dans R2) ni aucune clé :
 * seulement les empreintes des jetons d'ouverture et de suivi, des tailles et des échéances.
 * Un secret ouvert n'est lisible que par la page qui l'a ouvert ; il s'efface quand elle
 * confirme l'avoir reçu, ou à l'échéance. Tant que personne ne l'a ouvert, son expéditeur
 * peut le reprendre.
 *
 * Après destruction, il reste une pierre tombale « gone », qui dit pourquoi le
 * secret n'est plus là. À son terme (`limits.tombstoneSeconds`), l'objet s'efface en
 * entier. Rien ne reviendra à cette adresse : le Worker en tire une nouvelle au hasard
 * pour chaque secret.
 *
 * Chercher un identifiant inconnu n'écrit rien, et un objet où rien n'a été écrit
 * disparaît de lui-même. Sans cela, chaque faux lien visité laisserait une trace
 * définitive, et un script finirait par remplir le stockage.
 *
 * Concurrence : un appel peut s'intercaler pendant une attente réseau (R2). L'état est
 * donc relu après chacune, et rien d'asynchrone ne sépare cette lecture de la
 * transition qu'elle décide : les empreintes sont calculées avant.
 */
import { DurableObject } from "cloudflare:workers";
import { projectConfig } from "../project/config/index";
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import type { Ending } from "../shared/daily-totals";
import { expectedPartBytes } from "../shared/layout";
import type { GoneReason, NewRequestRequest, RequestGoneReason, SpareKey } from "../shared/protocol";
import { receiveWindowSeconds } from "../shared/receive-window";
import type { DailyRefusal, DailyTerms } from "./daily-budget";
import { sameBytes, sha256 } from "./digest";
import { dailyBudget } from "./objects";
import {
  type AnswerResult,
  type CancelResult,
  type CollectResult,
  RequestDesk,
  type RequestStatusResult,
  type SpareKeyResult,
  type UnlockResult,
} from "./request-desk";
import { tombstoneDeadline } from "./tombstone";

/** Objets R2 à effacer, et envoi multipart à abandonner s'il y en a un. */
interface Cleanup {
  readonly key: string;
  readonly uploadId: string | null;
}

/** Ce qui reste d'un secret détruit, jusqu'à `deadline`. */
interface Tombstone {
  readonly state: "gone";
  /** Ce qu'il reste à effacer dans R2 ; null une fois que c'est fait. */
  readonly cleanup: Cleanup | null;
  readonly reason: GoneReason | null;
  /** Empreinte du jeton de la page qui l'avait ouvert sans confirmer l'avoir reçu ; null sinon. */
  readonly readerHash: string | null;
  readonly deadline: number;
}

/** Ce qu'un secret garde de son origine, de sa création à sa fin. */
interface Marked {
  /** Un contrôle automatique l'a créé, et l'a déclaré (`CHECK_HEADER`) : sa fin se comptera à part. Le secret d'un visiteur ne porte aucune marque. */
  check?: true;
}

/** Un secret complet, scellé ou ouvert. */
interface WholeSecret extends Marked {
  kind: "text" | "file";
  key: string;
  tokenHash: string;
  /** Empreinte du jeton de suivi. Null ou absente : créé par une page, ou une version, qui n'en donnait pas. */
  followHash?: string | null;
  size: number;
  attemptsLeft: number;
  /**
   * Chaque jeton faux déjà compté, sous une empreinte tirée aussi du jeton de la page qui l'a donné. Rien ne garde ce
   * dernier : même avec le lien, on ne peut pas y chercher la phrase qui a été tapée, parfois un autre mot de passe.
   */
  refused?: readonly string[];
  deadline: number;
}

type ReadyRecord = WholeSecret & { state: "ready" };
/** Ouvert par une page, qui n'a pas encore confirmé avoir tout reçu : elle seule peut redemander le contenu. */
type OpenedRecord = WholeSecret & { state: "opened"; readerHash: string };

type SecretRecord =
  | (Marked & { state: "creating"; kind: "text"; key: string; deadline: number })
  | (Marked & {
      state: "uploading";
      kind: "file";
      key: string;
      tokenHash: string;
      followHash?: string | null;
      ttlSeconds: number;
      size: number;
      partCount: number;
      /** Null le temps que R2 ouvre l'envoi multipart. */
      uploadId: string | null;
      /** Numéro de morceau → etag renvoyé par R2. */
      parts: Record<string, string>;
      /** Envois encore permis, tous morceaux confondus, assemblage compris. */
      sendsLeft: number;
      deadline: number;
    })
  | ReadyRecord
  | OpenedRecord
  | Tombstone;

type LiveRecord = Exclude<SecretRecord, Tombstone>;

export type CreateResult = { status: "created"; expiresAt: number | null } | { status: "conflict" };
/** Plus de secret ; la raison est null quand elle est inconnue (aucun secret à cette adresse). */
export type Gone = { status: "gone"; reason: GoneReason | null };
export type OpenResult =
  | { status: "text"; ciphertext: string }
  | { status: "file"; size: number }
  | { status: "bad-token"; attemptsLeft: number }
  | Gone;
export type PartResult =
  | { status: "ok"; key: string; uploadId: string }
  | { status: "gone" }
  | { status: "invalid" }
  /** Le volume du jour est plein, ou cette connexion a déjà pris sa part de la journée. */
  | { status: DailyRefusal };
export type CompleteResult =
  | { status: "created"; expiresAt: number }
  | { status: "gone" }
  | { status: "incomplete" }
  /** À redemander : R2 a manqué l'assemblage (`missed`), ou une demande précédente y travaille encore. */
  | { status: "busy"; missed: boolean }
  | { status: "invalid" };
export type DownloadResult = { status: "ok"; key: string } | Gone;
export type WithdrawResult = { status: "bad-token" } | Gone;
export type StatusResult =
  | { status: "sealed"; kind: "text" | "file"; expiresAt: number; size: number | null }
  | Gone;

interface NewSecretInput {
  readonly id: string;
  readonly tokenHash: string;
  readonly followHash: string | null;
  readonly ttlSeconds: number;
  /** Créé par un contrôle automatique. */
  readonly check?: boolean | undefined;
}

export interface NewTextInput extends NewSecretInput {
  readonly ciphertext: Uint8Array;
}

export interface NewFileInput extends NewSecretInput {
  readonly size: number;
  readonly partCount: number;
}

/** Délai avant une nouvelle tentative de nettoyage de R2. */
const CLEANUP_FIRST_RETRY_MS = 60 * 1000;
/** Les suivants : une panne qui dure ne doit pas épuiser le quota d'écritures du compte. */
const CLEANUP_NEXT_RETRY_MS = 60 * 60 * 1000;
/** Délai pour déposer un texte chiffré dans R2. */
const CREATE_WINDOW_MS = 5 * 60 * 1000;

/** Clé du seul enregistrement d'un secret. */
export const RECORD_KEY = "record";

/**
 * Ce que répond R2. S'il échoue, il ne reste de son erreur que le genre, sans message ni cause : elle peut
 * nommer la clé du contenu, donc l'identifiant du secret, et ce que lance un objet entre dans les journaux.
 */
function fromR2<T>(answer: Promise<T>): Promise<T> {
  return answer.catch((error: unknown) => {
    throw new Error(`R2 : ${error instanceof Error ? error.name : "inconnue"}`);
  });
}

/** Il est temps d'effacer : l'échéance est passée, ou R2 a gardé le contenu d'un secret déjà détruit. */
function isDue(record: SecretRecord): boolean {
  return Date.now() >= record.deadline || (record.state === "gone" && record.cleanup !== null);
}

const markOf = (check: boolean | undefined): Marked => (check === true ? { check } : {});

/** À l'échéance : expiré s'il attendait encore, ouvert s'il l'était déjà ; rien à dire d'un envoi inachevé. */
function reasonAtDeadline(record: LiveRecord): Ending | null {
  if (record.state === "ready") return "expired";
  return record.state === "opened" ? "opened" : null;
}

/** L'empreinte de la page qui a ouvert ce secret, tant qu'elle n'a pas confirmé l'avoir reçu. */
function readerHashOf(record: SecretRecord | null): string | null {
  return record?.state === "opened" || record?.state === "gone" ? record.readerHash : null;
}

function hasReader(record: SecretRecord | null, reader: Uint8Array<ArrayBuffer>): boolean {
  const hash = readerHashOf(record);
  return hash !== null && sameBytes(reader, fromBase64Url(hash));
}

function isOpenedBy(record: SecretRecord | null, reader: Uint8Array<ArrayBuffer>): record is OpenedRecord {
  return record?.state === "opened" && hasReader(record, reader);
}

export class SecretBox extends DurableObject<Env> {
  /**
   * Un fichier est en train d'être assemblé. Seulement en mémoire : si l'objet redémarre au
   * milieu, plus personne n'y travaille, et la demande suivante reprend au lieu d'attendre.
   */
  private assembling = false;

  /** Cet objet sert à un secret ou à une demande, jamais aux deux. */
  private readonly desk = new RequestDesk(this.ctx.storage);

  // --- Création ------------------------------------------------------------

  async createText(input: NewTextInput): Promise<CreateResult> {
    if (this.load() !== null) return { status: "conflict" };
    const key = projectConfig.storage.textPrefix + input.id;
    const deadline = Date.now() + CREATE_WINDOW_MS;
    const mark = markOf(input.check);
    this.save({ state: "creating", kind: "text", key, deadline, ...mark });
    await this.ctx.storage.setAlarm(deadline);
    try {
      await fromR2(this.env.BLOBS.put(key, input.ciphertext));
    } catch (error) {
      await this.destroy({ key, uploadId: null });
      throw error;
    }
    // L'échéance a pu passer pendant l'envoi : l'alarme a alors déjà tout effacé, même si elle n'a pas pu l'écrire.
    const created = this.load();
    if (created?.state !== "creating" || Date.now() >= created.deadline) {
      await this.eraseLate({ key, uploadId: null });
      return { status: "conflict" };
    }
    const expiresAt = Date.now() + input.ttlSeconds * 1000;
    this.save({
      state: "ready",
      kind: "text",
      key,
      tokenHash: input.tokenHash,
      followHash: input.followHash,
      size: input.ciphertext.byteLength,
      attemptsLeft: projectConfig.limits.openAttempts,
      deadline: expiresAt,
      ...mark,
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
      followHash: input.followHash,
      ttlSeconds: input.ttlSeconds,
      size: input.size,
      partCount: input.partCount,
      uploadId: null,
      parts: {},
      sendsLeft: (input.partCount + 1) * projectConfig.limits.sendsPerPart,
      deadline,
      ...markOf(input.check),
    };
    this.save(record);
    await this.ctx.storage.setAlarm(deadline);
    let uploadId: string;
    try {
      uploadId = (await fromR2(this.env.BLOBS.createMultipartUpload(key))).uploadId;
    } catch (error) {
      await this.destroy({ key, uploadId: null });
      throw error;
    }
    if (this.load()?.state !== "uploading") {
      await this.eraseLate({ key, uploadId });
      return { status: "conflict" };
    }
    this.save({ ...record, uploadId });
    return { status: "created", expiresAt: null };
  }

  /**
   * Autorise l'envoi de `bytes` octets comme morceau `partNumber`. Chaque envoi autorisé
   * compte, qu'il aboutisse ou non : un morceau peut repartir après une coupure, pas sans
   * fin. Au-delà, le fichier est abandonné. Un envoi refusé, lui, n'écrit rien, ni ici ni
   * dans le compteur du jour : insister ne doit pas épuiser les écritures du service.
   */
  async beginPart(partNumber: number, bytes: number, daily: DailyTerms): Promise<PartResult> {
    const record = this.load();
    if (record?.state !== "uploading" || record.uploadId === null || this.assembling) return { status: "gone" };
    if (Date.now() >= record.deadline || record.sendsLeft <= 0) {
      await this.destroy(this.cleanupFor(record));
      return { status: "gone" };
    }
    if (bytes !== expectedPartBytes(record.size, partNumber)) return { status: "invalid" };
    // Le volume du jour compte ce qui arrive vraiment, pas ce qui est annoncé, et du même côté que le fichier.
    const counted = await dailyBudget(this.env).receive(bytes, { ...daily, check: record.check });
    if (counted !== true) return { status: counted };
    // Pendant cette attente, d'autres envois ont pu prendre les derniers permis, le fichier s'assembler, ou l'échéance passer.
    const current = this.load();
    if (current?.state !== "uploading" || this.assembling || current.sendsLeft <= 0) return { status: "gone" };
    this.save({ ...current, sendsLeft: current.sendsLeft - 1 });
    return { status: "ok", key: record.key, uploadId: record.uploadId };
  }

  async recordPart(partNumber: number, etag: string): Promise<{ status: "ok" | "gone" }> {
    const record = this.load();
    if (record?.state !== "uploading" || this.assembling) return { status: "gone" };
    this.save({ ...record, parts: { ...record.parts, [String(partNumber)]: etag } });
    return { status: "ok" };
  }

  /** Assemble le fichier. Compte comme un envoi : R2 facture cette opération, et l'échec ne se répète pas sans fin. */
  async completeFile(): Promise<CompleteResult> {
    const record = this.load();
    // La réponse s'est perdue, et le navigateur redemande : c'est déjà fait, ou en cours.
    if (record?.state === "ready" && record.kind === "file") return { status: "created", expiresAt: record.deadline };
    if (record?.state !== "uploading" || record.uploadId === null) return { status: "gone" };
    if (this.assembling) return { status: "busy", missed: false };
    if (Date.now() >= record.deadline || record.sendsLeft <= 0) {
      await this.destroy(this.cleanupFor(record));
      return { status: "gone" };
    }
    const parts: R2UploadedPart[] = [];
    for (let partNumber = 1; partNumber <= record.partCount; partNumber++) {
      const etag = record.parts[String(partNumber)];
      if (etag === undefined) return { status: "incomplete" };
      parts.push({ partNumber, etag });
    }
    this.save({ ...record, sendsLeft: record.sendsLeft - 1 });
    this.assembling = true;
    const size = await this.assemble(record.key, record.uploadId, parts);
    this.assembling = false;
    // L'échéance a pu passer pendant ce temps, ou un signalement arriver : ce que R2 vient peut-être d'assembler s'efface aussi.
    if (this.load()?.state !== "uploading") {
      await this.eraseLate(this.cleanupFor(record));
      return { status: "gone" };
    }
    if (size === null) return { status: "busy", missed: true };
    if (size !== record.size) {
      await this.destroy(this.cleanupFor(record));
      return { status: "invalid" };
    }
    const expiresAt = Date.now() + record.ttlSeconds * 1000;
    this.save({
      state: "ready",
      kind: "file",
      key: record.key,
      tokenHash: record.tokenHash,
      followHash: record.followHash ?? null,
      size: record.size,
      attemptsLeft: projectConfig.limits.openAttempts,
      deadline: expiresAt,
      ...markOf(record.check),
    });
    await this.ctx.storage.setAlarm(expiresAt);
    return { status: "created", expiresAt };
  }

  /** La taille du fichier assemblé ; null si R2 n'y est pas arrivé. */
  private async assemble(key: string, uploadId: string, parts: R2UploadedPart[]): Promise<number | null> {
    try {
      return (await this.env.BLOBS.resumeMultipartUpload(key, uploadId).complete(parts)).size;
    } catch {
      // R2 a pu finir et sa réponse se perdre : le fichier est alors là, en entier.
      const object = await this.env.BLOBS.head(key).catch(() => null);
      return object?.size ?? null;
    }
  }

  // --- Ouverture -------------------------------------------------------------

  /** Ne consomme ni le secret ni ses essais, et n'écrit rien tant qu'il attend. */
  async status(): Promise<StatusResult> {
    const record = this.load();
    if (record?.state !== "ready" || Date.now() >= record.deadline) return this.gone(record);
    return { status: "sealed", kind: record.kind, expiresAt: record.deadline, size: record.kind === "file" ? record.size : null };
  }

  /**
   * Ouvre le secret pour une seule page, celle qui a tiré `readerToken`. Si la connexion
   * lâche avant que tout soit arrivé, elle peut recommencer jusqu'à l'échéance ; pour
   * toute autre, le secret est déjà ouvert.
   */
  async open(token: string, readerToken: string): Promise<OpenResult> {
    // Calculs asynchrones d'abord : ensuite, lecture et décision sans interruption.
    const [given, page] = [fromBase64Url(token), fromBase64Url(readerToken)];
    const presented = await sha256(given);
    const reader = await sha256(page);
    const attempt = await sha256(new Uint8Array([...page, ...given]));

    const found = this.load();
    if (found?.state !== "ready" && !isOpenedBy(found, reader)) return this.gone(found, reader);
    if (Date.now() >= found.deadline) return this.gone(found, reader);
    if (!sameBytes(presented, fromBase64Url(found.tokenHash))) return this.refuse(found, toBase64Url(attempt));

    // Un texte part avec la réponse. Il est lu avant l'ouverture : si R2 ne répond pas,
    // rien n'a changé, et le secret attend toujours.
    const ciphertext = found.kind === "text" ? await this.readText(found) : null;

    // Pendant cette attente, une autre page a pu ouvrir le secret, ou l'échéance passer.
    const record = this.load();
    if (record?.state !== "ready" && !isOpenedBy(record, reader)) return this.gone(record, reader);
    if (Date.now() >= record.deadline) return this.gone(record, reader);
    if (record.kind === "text" && ciphertext === null) {
      await this.destroy(this.cleanupFor(record));
      return { status: "gone", reason: null };
    }
    if (record.state === "ready") {
      const deadline = Date.now() + receiveWindowSeconds(record.kind === "file" ? record.size : 0) * 1000;
      // Des essais neufs : cette page a donné le bon jeton, et peut encore se tromper en le redonnant après une coupure.
      this.save({ ...record, state: "opened", readerHash: toBase64Url(reader), attemptsLeft: projectConfig.limits.openAttempts, refused: [], deadline });
      await this.ctx.storage.setAlarm(deadline);
    }
    return ciphertext === null ? { status: "file", size: record.size } : { status: "text", ciphertext: toBase64Url(ciphertext) };
  }

  /**
   * Le texte chiffré ; null si R2 ne l'a plus. Le bon jeton s'écrit d'abord, comme un faux, alors que rien ne
   * change encore. Un objet qui ne peut plus écrire, quota du jour épuisé par exemple, ne compte plus les essais :
   * il doit les refuser tous pareil, sans que la réponse, ni le temps que prend R2, dise lequel était bon. Un
   * fichier n'attend pas R2 pour s'ouvrir : l'écriture qui l'ouvre suffit. Une fois ouvert, le secret se redonne sans
   * rien écrire : le refuser le ferait perdre à la page qui est en train de le recevoir.
   */
  private async readText(record: ReadyRecord | OpenedRecord): Promise<Uint8Array | null> {
    // Sans rien attendre depuis la lecture de cet état : écrit plus tard, il refermerait un secret ouvert entre-temps.
    if (record.state === "ready") this.save(record);
    const object = await fromR2(this.env.BLOBS.get(record.key));
    return object === null ? null : new Uint8Array(await fromR2(object.arrayBuffer()));
  }

  /**
   * Un jeton faux coûte un essai ; au dernier, le secret s'efface. Même après l'ouverture : l'onglet garde de quoi
   * redemander le contenu, mais pas la phrase, et quelqu'un d'autre peut le rouvrir. Le secret finit alors « ouvert » :
   * qui intercepte le lien et le lit n'aurait sinon qu'à se tromper cinq fois ensuite pour que le destinataire lise
   * « trop d'essais » au lieu de « déjà lu ».
   *
   * Le même, que redonne la même page, n'en coûte pas un autre : elle n'a pas eu la réponse, et la demande est repartie.
   * Une seule faute de frappe effacerait sinon le secret sur un mauvais réseau. Qui essaie des phrases n'y gagne rien :
   * il savait déjà celle-ci fausse.
   */
  private async refuse(record: ReadyRecord | OpenedRecord, attempt: string): Promise<OpenResult> {
    const { refused = [] } = record;
    if (refused.includes(attempt)) return { status: "bad-token", attemptsLeft: record.attemptsLeft };
    const attemptsLeft = record.attemptsLeft - 1;
    if (attemptsLeft <= 0) await this.end(record, record.state === "opened" ? "opened" : "attempts");
    else this.save({ ...record, attemptsLeft, refused: [...refused, attempt] });
    return { status: "bad-token", attemptsLeft: Math.max(attemptsLeft, 0) };
  }

  /** Le fichier part vers la page qui l'a ouvert, autant de fois qu'il le faut jusqu'à l'échéance. */
  async authorizeDownload(readerToken: string): Promise<DownloadResult> {
    const reader = await sha256(fromBase64Url(readerToken));
    const record = this.load();
    const mine = isOpenedBy(record, reader);
    if (mine && Date.now() >= record.deadline) return this.gone(record, reader);
    if (mine && record.kind === "file") return { status: "ok", key: record.key };
    // Il attend encore, ou c'est un texte, parti avec l'ouverture : rien à télécharger, mais rien de perdu.
    if (mine || (record?.state === "ready" && Date.now() < record.deadline)) return { status: "gone", reason: null };
    return this.gone(record, reader);
  }

  /** La page a tout reçu et tout déchiffré : le contenu s'efface. Vrai s'il n'en reste rien. */
  async received(readerToken: string): Promise<boolean> {
    const reader = await sha256(fromBase64Url(readerToken));
    const record = this.load();
    if (isOpenedBy(record, reader)) return this.end(record, "opened");
    // Arrivé de justesse : l'alarme a déjà effacé, à l'échéance.
    return record?.state === "gone" && record.cleanup === null && hasReader(record, reader);
  }

  // --- Suivi -----------------------------------------------------------------

  /**
   * L'expéditeur reprend son secret tant que personne ne l'a ouvert. Ensuite, il est trop tard :
   * le contenu est à la page qui le reçoit. Un jeton faux ne compte pas comme un essai d'ouverture.
   */
  async withdraw(followToken: string): Promise<WithdrawResult> {
    const presented = await sha256(fromBase64Url(followToken));
    const record = this.load();
    // Déjà repris, lu ou expiré : la réponse que donnerait `status`, sans rien demander de plus.
    if (record?.state !== "ready" || Date.now() >= record.deadline) return this.gone(record);
    const expected = record.followHash ?? null;
    if (expected === null || !sameBytes(presented, fromBase64Url(expected))) return { status: "bad-token" };
    await this.end(record, "withdrawn");
    return { status: "gone", reason: "withdrawn" };
  }

  // --- Demande d'un secret -----------------------------------------------------

  async createRequest(input: NewRequestRequest): Promise<number | null> {
    return this.load() === null ? this.desk.create(input) : null;
  }

  async requestStatus(): Promise<RequestStatusResult> {
    return this.desk.status();
  }

  async answerRequest(token: string, answer: string): Promise<AnswerResult> {
    return this.desk.answer(token, answer);
  }

  async collectAnswer(token: string): Promise<CollectResult> {
    return this.desk.collect(token);
  }

  async cancelRequest(token: string): Promise<CancelResult> {
    return this.desk.cancel(token);
  }

  async keepSpareKey(token: string, spare: SpareKey): Promise<SpareKeyResult> {
    return this.desk.keepSpareKey(token, spare);
  }

  async unlockRequest(token: string): Promise<UnlockResult> {
    return this.desk.unlock(token);
  }

  // --- Signalement -----------------------------------------------------------

  /**
   * Un lien signalé : le secret s'efface sans être ouvert, comme après trop d'essais, et c'est ce
   * que lira le destinataire. S'il est déjà ouvert, il est trop tard. Un fichier encore en route
   * s'arrête aussi : l'expéditeur a son lien dès le début de l'envoi, et a pu le donner. Une demande
   * s'efface de même. `erased` : effacé à l'instant.
   */
  async neutralize(): Promise<{ erased: boolean; reason: GoneReason | RequestGoneReason | null }> {
    const request = await this.desk.neutralize();
    if (request !== null) return request;
    const record = this.load();
    if (record === null || record.state === "gone" || record.state === "opened" || Date.now() >= record.deadline) return { erased: false, reason: this.gone(record).reason };
    await this.end(record, "attempts");
    return { erased: true, reason: "attempts" };
  }

  // --- Échéances ----------------------------------------------------------

  override async alarm(): Promise<void> {
    if (await this.desk.alarm()) return;
    const record = this.load();
    if (record === null) return;
    if (isDue(record)) await this.erase(record, CLEANUP_NEXT_RETRY_MS);
    else await this.ctx.storage.setAlarm(record.deadline);
  }

  // --- Interne -------------------------------------------------------------

  /**
   * Pourquoi le secret n'est plus là. La page qui l'avait ouvert sans tout recevoir l'apprend :
   * elle croirait sinon que quelqu'un d'autre l'a lu.
   *
   * Échu, ou resté dans R2, il s'efface ici si l'alarme ne l'a pas fait. Elle tarde, ou elle a renoncé :
   * quand l'objet ne peut plus écrire, Cloudflare ne la rejoue que quelques minutes, puis plus jamais. La
   * pierre tombale s'écrit dans ce même tour, donc avant que la réponse parte. R2 finit après, sans faire
   * attendre personne ; s'il n'y arrive pas, l'alarme ou l'appel suivant recommence.
   */
  private gone(record: SecretRecord | null, reader: Uint8Array<ArrayBuffer> | null = null): Gone {
    if (record === null) return { status: "gone", reason: null };
    if (isDue(record)) this.ctx.waitUntil(this.erase(record, CLEANUP_FIRST_RETRY_MS).catch(() => undefined));
    if (reader !== null && hasReader(record, reader)) return { status: "gone", reason: "unreceived" };
    return { status: "gone", reason: record.state === "gone" ? record.reason : reasonAtDeadline(record) };
  }

  private cleanupFor(record: LiveRecord): Cleanup {
    return { key: record.key, uploadId: record.state === "uploading" ? record.uploadId : null };
  }

  /**
   * Efface ce dont l'heure est venue (`isDue`) : un secret échu, dont la pierre tombale dira pourquoi, un contenu
   * que R2 avait gardé, à reprendre dans `retryMs` s'il ne répond toujours pas, ou une pierre tombale à son terme.
   * Rien d'asynchrone ne précède l'écriture : `gone` répond sans attendre la suite.
   */
  private async erase(record: SecretRecord, retryMs: number): Promise<void> {
    const cleanup = record.state === "gone" ? record.cleanup : this.cleanupFor(record);
    // Fin de la pierre tombale : l'objet n'a plus rien en stockage, il cesse d'exister.
    if (cleanup === null) return this.ctx.storage.deleteAll();
    try {
      if (record.state === "gone") await this.clearContent(record, retryMs);
      else await this.expire(record);
    } catch (error) {
      // L'objet ne peut plus écrire, quota du jour épuisé par exemple. Le contenu part quand
      // même : l'accès est déjà fermé, et la pierre tombale attendra. Pas un fichier que R2 assemble
      // encore : si l'objet peut de nouveau écrire à la fin, `completeFile` l'annoncerait, vide.
      if (!this.assembling) await this.runCleanup(cleanup);
      throw error;
    }
  }

  /** L'échéance est passée : tout s'efface, et la pierre tombale dit pourquoi. */
  private expire(record: LiveRecord): Promise<boolean> {
    const reason = reasonAtDeadline(record);
    return reason === null ? this.destroy(this.cleanupFor(record)) : this.end(record, reason, readerHashOf(record));
  }

  /** Le secret se termine : il s'efface, et cette fin s'ajoute aux totaux du jour, du côté où il a été créé. */
  private end(record: LiveRecord, reason: Ending, readerHash: string | null = null): Promise<boolean> {
    const erased = this.destroy(this.cleanupFor(record), reason, readerHash);
    // Une fois la pierre tombale écrite, plus rien ne rappelle cette fonction : chaque fin compte une fois.
    this.ctx.waitUntil(this.countEnding(reason, record.check));
    return erased;
  }

  /**
   * Efface le secret : la pierre tombale, écrite d'abord, ferme l'accès, puis le contenu
   * part. Vrai s'il est parti ; sinon l'alarme s'en chargera. `reason` null : une création
   * qui n'a pas abouti, que personne n'a reçue ni ne cherchera.
   */
  private destroy(cleanup: Cleanup, reason: Ending | null = null, readerHash: string | null = null): Promise<boolean> {
    const tombstone: Tombstone = { state: "gone", cleanup, reason, readerHash, deadline: tombstoneDeadline(Date.now()) };
    this.save(tombstone);
    return this.clearContent(tombstone, CLEANUP_FIRST_RETRY_MS);
  }

  /** Le secret a pris fin pendant que R2 rangeait son contenu : ce qui vient d'arriver s'efface, et la raison déjà écrite reste. */
  private async eraseLate(cleanup: Cleanup): Promise<void> {
    const ended = this.load();
    if (ended?.state !== "gone") {
      await this.destroy(cleanup);
      return;
    }
    const tombstone = { ...ended, cleanup };
    this.save(tombstone);
    await this.clearContent(tombstone, CLEANUP_FIRST_RETRY_MS);
  }

  /** Ajoute cette fin aux totaux du jour. Personne n'attend ce compteur, et sa panne ne change rien au secret. */
  private async countEnding(ending: Ending, check: boolean | undefined): Promise<void> {
    try {
      await dailyBudget(this.env).countEnding(ending, check);
    } catch {
      // Le total du jour sera trop bas d'un : le secret, lui, est bien effacé.
    }
  }

  /**
   * Efface le contenu dans R2, puis laisse l'alarme attendre le terme. Si R2 ne répond
   * pas, elle recommence après `retryMs`, jusqu'à ce qu'il le fasse ; la règle de cycle
   * de vie du bucket reste le dernier filet.
   */
  private async clearContent(tombstone: Tombstone, retryMs: number): Promise<boolean> {
    await this.ctx.storage.setAlarm(Date.now() + retryMs);
    // R2 assemble encore ce fichier : parti trop tôt, l'effacement le manquerait. `completeFile` s'en charge à la fin.
    if (this.assembling) return false;
    try {
      if (tombstone.cleanup !== null) await this.runCleanup(tombstone.cleanup);
    } catch {
      return false;
    }
    // Le terme de la pierre tombale a pu passer pendant ce temps : l'objet n'existe plus, et rien ne doit l'y ramener.
    if (this.load() === null) return true;
    this.save({ ...tombstone, cleanup: null });
    await this.ctx.storage.setAlarm(tombstone.deadline);
    return true;
  }

  private async runCleanup(cleanup: Cleanup): Promise<void> {
    if (cleanup.uploadId !== null) {
      try {
        await this.env.BLOBS.resumeMultipartUpload(cleanup.key, cleanup.uploadId).abort();
      } catch {
        // Envoi déjà terminé ou abandonné : l'effacement ci-dessous suffit.
      }
    }
    await fromR2(this.env.BLOBS.delete(cleanup.key));
  }

  /** Le secret, ou null s'il n'y en a pas. Lire n'écrit rien, même la première fois. */
  private load(): SecretRecord | null {
    return this.ctx.storage.kv.get<SecretRecord>(RECORD_KEY) ?? null;
  }

  private save(record: SecretRecord): void {
    this.ctx.storage.kv.put(RECORD_KEY, record);
  }
}
