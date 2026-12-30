/**
 * Chiffrement d'un fichier par blocs (construction STREAM, celle du format age).
 *
 * Flux en clair : longueur de l'en-tête (u32) ‖ en-tête JSON {name, type, size}
 *                 ‖ contenu du fichier ‖ zéros jusqu'à la fin du dernier bloc.
 * Chaque bloc de 64 Kio est chiffré en AES-256-GCM avec un nonce formé du
 * numéro du bloc et d'un octet « dernier bloc », et « secret-share/v1/file »
 * comme donnée authentifiée. Un bloc modifié, déplacé, retiré ou ajouté fait
 * échouer le déchiffrement. Comme tous les blocs sont pleins, le serveur ne voit
 * qu'une taille arrondie à 64 Kio près.
 */
import { projectConfig } from "../project/config/index";
import { keepInBlob } from "../shared/blob-room";
import {
  ENCRYPTED_RECORD_BYTES,
  FILE_HEADER_MAX_BYTES,
  partCountFor,
  recordCountFor,
} from "../shared/layout";
import { trimEndWhere } from "../shared/trim-end";
import { type Bytes, ByteQueue, fromUtf8, utf8 } from "./bytes";
import { CryptoError } from "./errors";
import { FORMAT_LABEL, type SecretKeys } from "./keys";

const { recordBytes, partRecords } = projectConfig.crypto;

/** Nom de fichier conservé au plus, en caractères. */
export const FILE_NAME_MAX_CHARS = 255;
/** Au-delà, le contenu déchiffré passe de la mémoire vive à un Blob, que le navigateur peut mettre sur disque. */
const BLOB_FLUSH_BYTES = 8 * 1024 * 1024;

export interface FileHeader {
  readonly name: string;
  readonly type: string;
  readonly size: number;
}

/** Ce que lit le chiffreur, par tranches et dans l'ordre : un `Blob`, ou ce qui se lit comme lui. */
export interface FileContent {
  readonly size: number;
  slice(start: number, end: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

export interface DecryptedFile {
  readonly header: FileHeader;
  readonly blob: Blob;
}

const FILE_AAD = utf8(`${FORMAT_LABEL}/file`);

/** Nonce de 96 bits : 3 octets nuls, compteur sur 8 octets, drapeau « dernier bloc ». */
export function recordNonce(counter: number, last: boolean): Bytes {
  if (!Number.isSafeInteger(counter) || counter < 0) throw new RangeError("Compteur de bloc invalide");
  const nonce = new Uint8Array(12);
  const view = new DataView(nonce.buffer);
  view.setUint32(3, Math.floor(counter / 2 ** 32));
  view.setUint32(7, counter >>> 0);
  nonce[11] = last ? 1 : 0;
  return nonce;
}

/**
 * Caractères qui changent le sens de lecture ou ne se voient pas. Dans un nom de
 * fichier, ils servent à déguiser l'extension : « rapport\u202Efdp.exe » s'affiche
 * « rapportexe.pdf ». Les jointures dont ont besoin les émojis composés (U+200D)
 * et certaines écritures (U+200C) restent.
 */
// oxlint-disable-next-line no-control-regex -- les caractères de contrôle sont justement ceux qu'on retire.
const HIDDEN_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

/**
 * Le nom tel qu'on peut l'afficher et l'enregistrer sans tromper personne sur son
 * extension. Les points et les espaces de la fin partent aussi : le navigateur les
 * retire en enregistrant, et « facture.exe. » redeviendrait « facture.exe ».
 */
export function cleanFileName(name: string): string {
  const visible = name.replace(HIDDEN_CHARACTERS, "");
  return trimEndWhere(visible, (character) => character === "." || /\s/.test(character)) || visible;
}

/** Ramène un nom à `FILE_NAME_MAX_CHARS` caractères, sans couper un caractère en deux. */
export function clampFileName(name: string): string {
  const characters = Array.from(name);
  return characters.length <= FILE_NAME_MAX_CHARS ? name : characters.slice(0, FILE_NAME_MAX_CHARS).join("");
}

function encodeHeader(header: FileHeader): Bytes {
  // Windows accepte un nom qui contient la moitié d'un caractère. JSON l'écrirait telle quelle, et un
  // lecteur strict, celui d'Apple par exemple, refuserait tout l'en-tête.
  const name = header.name.replace(/\p{Surrogate}/gu, "\ufffd");
  const json = utf8(JSON.stringify({ name, type: header.type, size: header.size }));
  if (json.length > FILE_HEADER_MAX_BYTES) throw new CryptoError("too-large", "En-tête de fichier trop long");
  const prefix = new Uint8Array(4 + json.length);
  new DataView(prefix.buffer).setUint32(0, json.length);
  prefix.set(json, 4);
  return prefix;
}

function decodeHeader(bytes: Uint8Array): FileHeader {
  let value: unknown;
  try {
    value = JSON.parse(fromUtf8(bytes));
  } catch {
    throw new CryptoError("corrupt", "En-tête de fichier illisible");
  }
  if (typeof value !== "object" || value === null) throw new CryptoError("corrupt", "En-tête de fichier invalide");
  const { name, type, size } = value as Record<string, unknown>;
  if (
    typeof name !== "string" ||
    typeof type !== "string" ||
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > projectConfig.limits.fileMaxBytes
  ) {
    throw new CryptoError("corrupt", "En-tête de fichier invalide");
  }
  // L'expéditeur chiffre lui-même l'en-tête : le nom se nettoie à la réception.
  return { name: cleanFileName(name), type, size };
}

/** Chiffre un fichier morceau par morceau, en ne lisant que les tranches nécessaires. */
export class FileEncryptor {
  readonly recordCount: number;
  readonly ciphertextBytes: number;
  readonly partCount: number;
  private readonly prefix: Bytes;

  constructor(
    private readonly keys: SecretKeys,
    private readonly file: FileContent,
    header: FileHeader,
  ) {
    if (header.size !== file.size) throw new RangeError("La taille de l'en-tête ne correspond pas au fichier");
    if (file.size > projectConfig.limits.fileMaxBytes) throw new CryptoError("too-large", "Fichier trop volumineux");
    this.prefix = encodeHeader(header);
    this.recordCount = recordCountFor(this.prefix.length + file.size);
    this.ciphertextBytes = this.recordCount * ENCRYPTED_RECORD_BYTES;
    this.partCount = partCountFor(this.ciphertextBytes);
  }

  /**
   * Morceau `partNumber` (à partir de 1) : `partRecords` blocs chiffrés à la suite.
   * À chiffrer une seule fois par envoi : en cas de nouvel essai, renvoyer les
   * mêmes octets plutôt que relire le fichier.
   */
  async encryptPart(partNumber: number): Promise<Bytes> {
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > this.partCount) {
      throw new RangeError("Numéro de morceau invalide");
    }
    const first = (partNumber - 1) * partRecords;
    const end = Math.min(first + partRecords, this.recordCount);
    const plain = await this.readPlain(first * recordBytes, (end - first) * recordBytes);
    const out = new Uint8Array((end - first) * ENCRYPTED_RECORD_BYTES);
    for (let index = first; index < end; index++) {
      const offset = (index - first) * recordBytes;
      const sealed = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: recordNonce(index, index === this.recordCount - 1), additionalData: FILE_AAD },
        this.keys.fileKey,
        plain.subarray(offset, offset + recordBytes),
      );
      out.set(new Uint8Array(sealed), (index - first) * ENCRYPTED_RECORD_BYTES);
    }
    return out;
  }

  /** Tranche [start, start + length) du flux en clair : en-tête, contenu, puis zéros. */
  private async readPlain(start: number, length: number): Promise<Bytes> {
    const out = new Uint8Array(length);
    const end = start + length;
    const prefixLength = this.prefix.length;
    if (start < prefixLength) {
      out.set(this.prefix.subarray(start, Math.min(end, prefixLength)), 0);
    }
    const fileStart = Math.max(start, prefixLength) - prefixLength;
    const fileEnd = Math.min(end, prefixLength + this.file.size) - prefixLength;
    if (fileEnd > fileStart) {
      const chunk = new Uint8Array(await this.file.slice(fileStart, fileEnd).arrayBuffer());
      out.set(chunk, Math.max(start, prefixLength) - start);
    }
    return out;
  }
}

/**
 * Déchiffre un fichier au fil de l'eau. Le dernier bloc reçu n'est déchiffré
 * qu'à la fin, avec le drapeau « dernier bloc » : un flux tronqué échoue donc.
 */
export class FileDecryptor {
  private readonly queue = new ByteQueue();
  private pending: Bytes | null = null;
  private counter = 0;
  private header: FileHeader | null = null;
  private prefixLength = 0;
  private collectedBytes = 0;
  private readonly blobs: Blob[] = [];
  private chunks: Bytes[] = [];
  private chunkBytes = 0;
  private finished = false;

  constructor(private readonly keys: SecretKeys) {}

  /** En-tête (nom, type, taille), connu dès le premier bloc déchiffré ; à confirmer par `finish()`. */
  get pendingHeader(): FileHeader | null {
    return this.header;
  }

  async push(chunk: Uint8Array): Promise<void> {
    if (this.finished) throw new Error("Déchiffrement déjà terminé");
    this.queue.push(chunk);
    while (this.queue.length >= ENCRYPTED_RECORD_BYTES) {
      const record = this.queue.take(ENCRYPTED_RECORD_BYTES);
      if (this.pending !== null) await this.open(this.pending, false);
      this.pending = record;
    }
  }

  async finish(): Promise<DecryptedFile> {
    if (this.finished) throw new Error("Déchiffrement déjà terminé");
    this.finished = true;
    if (this.queue.length !== 0 || this.pending === null) {
      throw new CryptoError("corrupt", "Fichier chiffré tronqué");
    }
    await this.open(this.pending, true);
    this.pending = null;
    const header = this.header;
    if (
      header === null ||
      this.collectedBytes !== header.size ||
      this.counter !== recordCountFor(this.prefixLength + header.size)
    ) {
      throw new CryptoError("corrupt", "Fichier chiffré incomplet");
    }
    await this.flush();
    return { header, blob: new Blob(this.blobs, { type: header.type || "application/octet-stream" }) };
  }

  private async open(record: Bytes, last: boolean): Promise<void> {
    let plain: Bytes;
    try {
      plain = new Uint8Array(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: recordNonce(this.counter, last), additionalData: FILE_AAD },
          this.keys.fileKey,
          record,
        ),
      );
    } catch {
      throw new CryptoError("corrupt", "Un bloc du fichier ne se déchiffre pas");
    }
    const offset = this.counter * recordBytes;
    this.counter += 1;

    if (this.header === null) {
      const headerLength = new DataView(plain.buffer).getUint32(0);
      if (headerLength > FILE_HEADER_MAX_BYTES || 4 + headerLength > plain.length) {
        throw new CryptoError("corrupt", "En-tête de fichier invalide");
      }
      this.header = decodeHeader(plain.subarray(4, 4 + headerLength));
      this.prefixLength = 4 + headerLength;
    }

    const contentEnd = this.prefixLength + this.header.size;
    const from = Math.max(offset, this.prefixLength);
    const to = Math.min(offset + recordBytes, contentEnd);
    if (to > from) await this.collect(plain.subarray(from - offset, to - offset));
  }

  private async collect(bytes: Bytes): Promise<void> {
    this.chunks.push(bytes);
    this.chunkBytes += bytes.length;
    this.collectedBytes += bytes.length;
    if (this.chunkBytes >= BLOB_FLUSH_BYTES) await this.flush();
  }

  private async flush(): Promise<void> {
    if (this.chunks.length === 0) return;
    this.blobs.push(await keepInBlob(this.chunks));
    this.chunks = [];
    this.chunkBytes = 0;
  }
}
