/**
 * Un navigateur qui manque de place pour les Blobs, tel que Chrome pour Android a été mesuré en navigation privée :
 * - au-delà de `capacity` octets gardés à la fois, un Blob se crée sans erreur, mais plus rien ne s'y lit ;
 * - un Blob dont plus rien ne se sert garde sa place, jusqu'à ce que le navigateur trie sa mémoire ;
 * - une demande de mémoire impossible l'oblige à la trier aussitôt.
 */
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { vi } from "vitest";

setFlagsFromString("--expose-gc");
const sortMemory = runInNewContext("gc") as () => void;

const RealBlob = Blob;
const RealArrayBuffer = ArrayBuffer;

/** Des octets confiés au navigateur : ils tiennent leur place tant qu'un Blob, ou un morceau de Blob, s'y rapporte. */
interface Held {
  readonly size: number;
}

/** À retirer avec `vi.unstubAllGlobals()`. `grow` : de la place se libère sur l'appareil. */
export function smallBlobRoom(capacity: number): { grow(bytes: number): void } {
  let room = capacity;
  /** Ce qui occupe la place, `ref` disant si quelque chose s'en sert encore. Node trie sa mémoire quand il veut : on ne le regarde qu'une fois ce navigateur-ci obligé de trier la sienne. */
  let kept: { size: number; ref: WeakRef<Held> }[] = [];
  const free = () => room - kept.reduce((sum, { size }) => sum + size, 0);

  class SmallRoomBlob extends RealBlob {
    held: readonly Held[] = [];
    readable = true;

    constructor(parts: BlobPart[] = [], options?: BlobPropertyBag) {
      super(parts, options);
      const blobs = parts.filter((part) => part instanceof SmallRoomBlob);
      const own: Held = { size: this.size - blobs.reduce((sum, blob) => sum + blob.size, 0) };
      this.readable = blobs.every((blob) => blob.readable) && own.size <= free();
      if (!this.readable) return;
      this.held = [...blobs.flatMap((blob) => blob.held), own];
      kept.push({ size: own.size, ref: new WeakRef(own) });
    }

    override slice(start?: number, end?: number, type?: string): Blob {
      const part = super.slice(start, end, type);
      return Object.assign(part, {
        held: this.held,
        arrayBuffer: () => (this.readable ? RealBlob.prototype.arrayBuffer.call(part) : Promise.reject(new DOMException("illisible", "NotReadableError"))),
      });
    }
  }

  vi.stubGlobal("Blob", SmallRoomBlob);
  vi.stubGlobal(
    "ArrayBuffer",
    class extends RealArrayBuffer {
      constructor(length: number) {
        if (length > 2 ** 32) {
          sortMemory();
          kept = kept.filter(({ ref }) => ref.deref() !== undefined);
          throw new RangeError("Array buffer allocation failed");
        }
        super(length);
      }
    },
  );
  return {
    grow(bytes) {
      room += bytes;
    },
  };
}
