/**
 * Lit le CBOR (RFC 8949), l'écriture dans laquelle une passkey se décrit quand on la crée. Elle n'y
 * met que des entiers, des octets, des textes, des listes et des tables, chacun annonçant sa
 * longueur. Tout le reste, et tout ce qui est mal formé, lève une erreur.
 */
type Bytes = Uint8Array<ArrayBuffer>;

export type CborValue = number | string | Bytes | readonly CborValue[] | CborMap;
export type CborMap = ReadonlyMap<CborValue, CborValue>;

/** Au-delà de 23, un nombre s'écrit à part ; ceci dit sur combien d'octets. */
const NUMBER_BYTES: Readonly<Record<number, number>> = { 24: 1, 25: 2, 26: 4 };

class Reader {
  private at = 0;

  constructor(private readonly bytes: Bytes) {}

  value(): CborValue {
    const [head = 0] = this.take(1);
    const number = this.number(head & 0b1_1111);
    switch (head >> 5) {
      case 0:
        return number;
      case 1:
        return -1 - number;
      case 2:
        return this.take(number);
      case 3:
        return new TextDecoder().decode(this.take(number));
      case 4:
        return Array.from({ length: number }, () => this.value());
      case 5:
        return new Map(Array.from({ length: number }, () => [this.value(), this.value()]));
      default:
        throw new TypeError("CBOR inattendu");
    }
  }

  private number(written: number): number {
    if (written < 24) return written;
    const size = NUMBER_BYTES[written];
    if (size === undefined) throw new TypeError("CBOR inattendu");
    return this.take(size).reduce((total, byte) => 256 * total + byte, 0);
  }

  private take(length: number): Bytes {
    const taken = this.bytes.slice(this.at, this.at + length);
    if (taken.byteLength < length) throw new TypeError("CBOR coupé");
    this.at += length;
    return taken;
  }
}

/** La valeur que commencent ces octets ; ce qui la suit est laissé de côté. */
export function readCbor(bytes: Bytes): CborValue {
  return new Reader(bytes).value();
}

/** Les octets rangés sous ce nom dans une table ; lève une erreur s'il n'y en a pas. */
export function bytesAt(table: CborValue, name: number | string): Bytes {
  const value: CborValue | undefined = table instanceof Map ? table.get(name) : undefined;
  if (!(value instanceof Uint8Array)) throw new TypeError(`octets absents : ${name}`);
  return value;
}
