/**
 * Une passkey logicielle : elle rend au Worker ce que rendent un téléphone ou un gestionnaire de
 * mots de passe, et ment sur ce qu'un test lui demande de changer.
 */
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import type { CreatePasskeyRequest, EnterRequest } from "../../src/dashboard/protocol";
import type { Place } from "../../src/dashboard/worker/passkey";

type Bytes = Uint8Array<ArrayBuffer>;

/** Ce qu'on peut changer à un échange ordinaire. */
export interface Lies {
  /** Champs du JSON écrit par le navigateur. */
  readonly client?: Readonly<Record<string, unknown>>;
  readonly rpId?: string;
  /** Présent (1), reconnu (4), synchronisable (8), synchronisé (16), passkey créée (64). */
  readonly flags?: number;
  /** Ne garde que ces premiers octets de ce que dit l'appareil. */
  readonly cutAt?: number;
  /** La clé publique de la passkey créée, en COSE. */
  readonly key?: Uint8Array;
}

const ECDSA = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };

const encoded = (text: string): Bytes => new TextEncoder().encode(text);
const digest = async (bytes: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
const joined = (...parts: readonly (Uint8Array | readonly number[])[]): Bytes => new Uint8Array(parts.flatMap((part) => [...part]));

/** Des octets en CBOR : leur nombre, puis eux. */
const cborBytes = (bytes: Bytes): Bytes => joined([0x59, bytes.byteLength >> 8, bytes.byteLength & 0xff], bytes);
/** Le début d'une table CBOR sans attestation, que terminent les octets de l'appareil. */
const NO_ATTESTATION = joined([0xa3, 0x63], encoded("fmt"), [0x64], encoded("none"), [0x67], encoded("attStmt"), [0xa0, 0x68], encoded("authData"));

/** Un entier positif en DER : sans zéro inutile, et un zéro devant si son premier bit est à 1. */
function derInteger(number: Bytes): Bytes {
  const start = number.findIndex((byte) => byte !== 0);
  const digits = number.subarray(start);
  const value = (digits[0] ?? 0) >= 0x80 ? joined([0], digits) : digits;
  return joined([0x02, value.byteLength], value);
}

/** La signature de WebCrypto, écrite comme une passkey la rend. */
export function derSignature(raw: Bytes): Bytes {
  const numbers = joined(derInteger(raw.subarray(0, 32)), derInteger(raw.subarray(32)));
  return joined([0x30, numbers.byteLength], numbers);
}

export class SoftPasskey {
  private constructor(
    private readonly keys: CryptoKeyPair,
    private readonly idBytes: Bytes,
  ) {}

  static async make(idSize = 16): Promise<SoftPasskey> {
    const keys = (await crypto.subtle.generateKey(ECDSA, false, ["sign", "verify"])) as CryptoKeyPair;
    return new SoftPasskey(keys, crypto.getRandomValues(new Uint8Array(idSize)));
  }

  /** Une autre clé qui se fait passer pour celle-ci : même identifiant. */
  async forged(): Promise<SoftPasskey> {
    return new SoftPasskey((await SoftPasskey.make()).keys, this.idBytes);
  }

  get id(): string {
    return toBase64Url(this.idBytes);
  }

  /** La clé publique, comme l'écrit une passkey (COSE) : une courbe, une signature, puis deux nombres. */
  async key(): Promise<Bytes> {
    const { x = "", y = "" } = (await crypto.subtle.exportKey("jwk", this.keys.publicKey)) as JsonWebKey;
    return joined([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21], cborBytes(fromBase64Url(x)), [0x22], cborBytes(fromBase64Url(y)));
  }

  /** Ce que rend `navigator.credentials.create`. */
  async create(challenge: string, place: Place, lies: Lies = {}): Promise<Omit<CreatePasskeyRequest, "code">> {
    const size = this.idBytes.byteLength;
    const description = joined(new Uint8Array(16), [size >> 8, size & 0xff], this.idBytes, lies.key ?? (await this.key()));
    const { authenticatorData, clientData } = await this.exchange("webauthn.create", challenge, place, { flags: 0b0101_1101, ...lies }, description);
    return { attestation: toBase64Url(joined(NO_ATTESTATION, cborBytes(authenticatorData))), clientData: toBase64Url(clientData) };
  }

  /** Ce que rend `navigator.credentials.get`. */
  async sign(challenge: string, place: Place, lies: Lies = {}): Promise<EnterRequest> {
    const { authenticatorData, clientData } = await this.exchange("webauthn.get", challenge, place, { flags: 0b0001_1101, ...lies });
    const raw = new Uint8Array(await crypto.subtle.sign(ECDSA, this.keys.privateKey, joined(authenticatorData, await digest(clientData))));
    return { id: this.id, authenticatorData: toBase64Url(authenticatorData), clientData: toBase64Url(clientData), signature: toBase64Url(derSignature(raw)) };
  }

  private async exchange(type: string, challenge: string, place: Place, { client, rpId = place.rpId, flags = 0, cutAt }: Lies, description: Bytes = new Uint8Array()) {
    return {
      authenticatorData: joined(await digest(encoded(rpId)), [flags, 0, 0, 0, 0], description).slice(0, cutAt),
      clientData: encoded(JSON.stringify({ type, challenge, origin: place.origin, crossOrigin: false, ...client })),
    };
  }
}
