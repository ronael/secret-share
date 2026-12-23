/** Octets possédant leur propre ArrayBuffer : la forme qu'attend WebCrypto. */
export type Bytes = Uint8Array<ArrayBuffer>;

const encoder = new TextEncoder();
/** `ignoreBOM` garde un U+FEFF en tête, que le décodeur retirerait sinon : le texte se lit tel qu'il a été écrit. */
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function utf8(text: string): Bytes {
  return encoder.encode(text);
}

/** Décode de l'UTF-8 strict : une séquence invalide lève une erreur au lieu d'être remplacée. */
export function fromUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

export function randomBytes(length: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function concatBytes(...parts: readonly Uint8Array[]): Bytes {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** File d'octets reçus par morceaux, dont on retire des blocs de taille fixe. */
export class ByteQueue {
  private readonly chunks: Uint8Array[] = [];
  private head = 0;
  private total = 0;

  get length(): number {
    return this.total;
  }

  push(chunk: Uint8Array): void {
    if (chunk.length === 0) return;
    this.chunks.push(chunk);
    this.total += chunk.length;
  }

  /** Retire exactement `count` octets ; à n'appeler que si `length >= count`. */
  take(count: number): Bytes {
    if (count > this.total) throw new RangeError("Pas assez d'octets en file");
    const out = new Uint8Array(count);
    let filled = 0;
    while (filled < count) {
      const chunk = this.chunks[0];
      if (chunk === undefined) throw new RangeError("File d'octets incohérente");
      const available = chunk.length - this.head;
      const used = Math.min(available, count - filled);
      out.set(chunk.subarray(this.head, this.head + used), filled);
      filled += used;
      this.head += used;
      if (this.head === chunk.length) {
        this.chunks.shift();
        this.head = 0;
      }
    }
    this.total -= count;
    return out;
  }
}
