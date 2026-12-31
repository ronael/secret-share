import { bytes, latin1 } from "./photos";

type Bytes = Uint8Array<ArrayBuffer>;

/** Un bout de contenu, lu au moment où on le demande. */
interface Source {
  readonly size: number;
  read(start: number, end: number): Bytes;
}

const fixed = (content: Bytes): Source => ({ size: content.length, read: (start, end) => content.slice(start, end) });
const cut = (source: Source, start: number, end: number): Source => ({ size: end - start, read: (from, to) => source.read(start + from, start + to) });

function sourceOf(part: unknown): readonly Source[] {
  if (part instanceof LateBlob) return part.sources;
  if (typeof part === "string") return [fixed(latin1(part))];
  return [fixed(bytes(part instanceof ArrayBuffer ? new Uint8Array(part) : (part as Uint8Array)))];
}

/**
 * Des fichiers comme Firefox les lit : le plus tard possible, et sans voir qu'un autre contenu a pris la place de celui
 * qu'on avait choisi. Il en lit alors autant d'octets qu'avant, aux mêmes endroits ; ceux de Node s'y refusent, comme Chrome.
 */
export class LateBlob {
  readonly sources: readonly Source[];
  readonly size: number;
  readonly type: string;

  constructor(parts: readonly unknown[] = [], { type = "" }: { type?: string } = {}) {
    this.sources = parts.flatMap(sourceOf);
    this.size = this.sources.reduce((total, { size }) => total + size, 0);
    this.type = type;
  }

  static from(sources: readonly Source[]): LateBlob {
    return Object.assign(new LateBlob(), { sources, size: sources.reduce((total, { size }) => total + size, 0) });
  }

  slice(from = 0, to = this.size): LateBlob {
    let at = 0;
    return LateBlob.from(
      this.sources.flatMap((source) => {
        const [start, end] = [Math.max(from - at, 0), Math.min(to - at, source.size)];
        at += source.size;
        return start < end ? [cut(source, start, end)] : [];
      }),
    );
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    return bytes(...this.sources.map((source) => source.read(0, source.size))).buffer;
  }

  stream(): ReadableStream<Bytes> {
    return new ReadableStream({
      start: async (own) => {
        own.enqueue(new Uint8Array(await this.arrayBuffer()));
        own.close();
      },
    });
  }
}

export class LateFile extends LateBlob {
  readonly lastModified = 0;

  constructor(parts: readonly unknown[], readonly name: string, options: { type?: string } = {}) {
    super(parts, options);
  }
}

/** Un fichier choisi, qu'on réenregistre juste après sa `moment`-ième lecture. `reads` : combien il y en a eu. */
export function savedLater(before: Bytes, after: Bytes, moment: number, name: string) {
  let reads = 0;
  const source: Source = {
    size: before.length,
    read(start, end) {
      reads += 1;
      return (reads <= moment ? before : after).slice(start, end);
    },
  };
  const file = Object.assign(new LateFile([], name), { sources: [source], size: before.length });
  return { chosen: file as unknown as File, reads: () => reads };
}
