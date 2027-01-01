/**
 * Le R2 du Worker et de ses objets, aux ordres du test : un appel peut être refusé, aboutir sans que
 * la réponse arrive, ou attendre son tour, le temps que d'autres actions passent.
 */
import { env } from "cloudflare:workers";

const real = Object.getPrototypeOf(env.BLOBS) as R2Bucket;

export class ObedientBucket {
  /** Le sort des prochains appels, un signe chacun : « x » refusé, « ? » fait mais sans réponse, « . » normal. */
  plan = "";
  /** Un appel a échoué. */
  broken = false;
  /** Chaque appel attend-il son tour, avant d'agir puis avant de répondre ? */
  takesTurns = false;
  /** Les appels qui attendent leur tour, dans l'ordre d'arrivée. */
  readonly waiting: { come: boolean }[] = [];
  /** La clé du premier appel : elle contient l'identifiant du secret, même si la page n'a pas eu de réponse. */
  key: string | null = null;
  /** Les envois en plusieurs morceaux que le service a ouverts, sauf ceux que R2 n'a pas voulu abandonner. */
  private readonly uploads = new Map<string, string>();
  /** Les morceaux arrivés, sous l'empreinte qu'en a reçue le service. */
  private readonly parts = new Map<string, R2UploadedPart>();

  constructor() {
    const { BLOBS } = env;
    Object.assign(BLOBS, {
      put: (key: string, value: Uint8Array) => this.pass(key, () => real.put.call(BLOBS, key, value)),
      get: (key: string) => this.pass(key, () => real.get.call(BLOBS, key), async (object) => object?.body.cancel()),
      head: (key: string) => this.pass(key, () => real.head.call(BLOBS, key)),
      delete: (key: string) => this.pass(key, () => real.delete.call(BLOBS, key)),
      createMultipartUpload: async (key: string) => {
        const upload = await this.pass(key, () => real.createMultipartUpload.call(BLOBS, key));
        this.uploads.set(upload.uploadId, key);
        return upload;
      },
      resumeMultipartUpload: (key: string, uploadId: string) => {
        const upload = real.resumeMultipartUpload.call(BLOBS, key, uploadId);
        return {
          // Chez Cloudflare, un morceau renvoyé garde son empreinte ; le R2 local en change à chaque fois.
          uploadPart: (partNumber: number, body: ReadableStream) =>
            this.pass(key, async () => {
              const etag = `part ${partNumber}`;
              this.parts.set(etag, await upload.uploadPart(partNumber, body));
              return { partNumber, etag };
            }),
          complete: (parts: R2UploadedPart[]) => this.pass(key, () => upload.complete(parts.map((part) => this.parts.get(part.etag) ?? part))),
          abort: () =>
            this.pass(key, () => upload.abort()).catch((error: unknown) => {
              // Le service n'insiste pas : la règle du bucket (r2-lifecycle.json) l'abandonne au bout d'un jour.
              this.uploads.delete(uploadId);
              throw error;
            }),
        };
      },
    });
  }

  /** Laisse avancer l'appel qui attend à cette place. */
  release(index: number): void {
    const [turn] = this.waiting.splice(index, 1);
    if (turn !== undefined) turn.come = true;
  }

  /** Reste-t-il un contenu dans R2, quelle que soit sa clé ? */
  async storesContent(): Promise<boolean> {
    return (await real.list.call(env.BLOBS)).objects.length > 0;
  }

  /** Reste-t-il un envoi en plusieurs morceaux ? Tant qu'il est ouvert, il accepte encore un morceau. */
  async hasUnfinishedUpload(): Promise<boolean> {
    const accepted = [...this.uploads].map(([uploadId, key]) => {
      const sent = real.resumeMultipartUpload.call(env.BLOBS, key, uploadId).uploadPart(1, new Uint8Array(1));
      return sent.then(() => true, () => false);
    });
    return (await Promise.all(accepted)).includes(true);
  }

  /** `drop` referme ce qu'a ouvert un appel dont la réponse se perd : Node garderait le fichier ouvert. */
  private async pass<T>(key: string, call: () => Promise<T>, drop?: (lost: T) => Promise<void>): Promise<T> {
    this.key ??= key;
    const fate = this.plan[0];
    this.plan = this.plan.slice(1);
    await this.turn();
    if (fate === "x") return this.fail();
    const result = await call();
    await this.turn();
    if (fate !== "?") return result;
    await drop?.(result);
    return this.fail();
  }

  private fail(): never {
    this.broken = true;
    // Le texte d'une coupure ordinaire : l'outil de test n'affiche pas ces erreurs, qui rempliraient l'écran.
    throw new Error("disconnected: operation canceled");
  }

  /** Attend en regardant : le runtime interdit au test de résoudre lui-même la promesse d'un objet. */
  private async turn(): Promise<void> {
    if (!this.takesTurns) return;
    const turn = { come: false };
    this.waiting.push(turn);
    while (!turn.come) await scheduler.wait(0);
  }
}
