/**
 * Le R2 du Worker et de ses objets, aux ordres du test : un appel peut être refusé, aboutir sans que
 * la réponse arrive, ou attendre son tour, le temps que d'autres actions passent.
 */
import { env } from "cloudflare:workers";

const real = Object.getPrototypeOf(env.BLOBS) as R2Bucket;

/** Le texte d'une coupure ordinaire : l'outil de test n'affiche pas ces erreurs, qui rempliraient l'écran. */
export const OUTAGE = "disconnected: operation canceled";

interface Turn {
  /** L'appel vient de l'objet du secret, et disparaît avec lui s'il plante ; sinon, du Worker. */
  readonly byObject: boolean;
  come: boolean;
}

export class ObedientBucket {
  /** Le sort des prochains appels, un signe chacun : « x » refusé, « ? » fait mais sans réponse, « . » normal. */
  plan = "";
  /** Un appel a échoué. */
  broken = false;
  /** Chaque appel attend-il son tour, avant d'agir puis avant de répondre ? */
  takesTurns = false;
  /** Les appels qui attendent leur tour, dans l'ordre d'arrivée. */
  waiting: Turn[] = [];
  /** La clé du premier appel : elle contient l'identifiant du secret, avant même que le Worker le donne. */
  key: string | null = null;
  /** Les envois en plusieurs morceaux que le service a ouverts, sauf ceux que R2 n'a pas voulu abandonner. */
  private readonly uploads = new Map<string, string>();

  constructor() {
    const { BLOBS } = env;
    Object.assign(BLOBS, {
      put: (key: string, value: Uint8Array) => this.pass(key, true, () => real.put.call(BLOBS, key, value)),
      // Le Worker lit lui-même les fichiers ; un texte part avec la réponse de l'objet.
      get: (key: string) => this.pass(key, key.startsWith("t/"), () => real.get.call(BLOBS, key)),
      head: (key: string) => this.pass(key, true, () => real.head.call(BLOBS, key)),
      delete: (key: string) => this.pass(key, true, () => real.delete.call(BLOBS, key)),
      createMultipartUpload: async (key: string) => {
        const upload = await this.pass(key, true, () => real.createMultipartUpload.call(BLOBS, key));
        this.uploads.set(upload.uploadId, key);
        return upload;
      },
      resumeMultipartUpload: (key: string, uploadId: string) => {
        const upload = real.resumeMultipartUpload.call(BLOBS, key, uploadId);
        return {
          uploadPart: (number: number, body: ReadableStream) => this.pass(key, false, () => upload.uploadPart(number, body)),
          complete: (parts: R2UploadedPart[]) => this.pass(key, true, () => upload.complete(parts)),
          abort: () =>
            this.pass(key, true, () => upload.abort()).catch((error: unknown) => {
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

  /** Plus personne n'attend, et les suivants n'attendront pas. */
  releaseAll(): void {
    this.takesTurns = false;
    while (this.waiting.length > 0) this.release(0);
  }

  /** L'objet a planté : ses appels en cours n'aboutiront plus. */
  forgetObject(): void {
    this.waiting = this.waiting.filter(({ byObject }) => !byObject);
  }

  /** Le contenu est-il vraiment dans R2 ? */
  async storesContent(): Promise<boolean> {
    return this.key !== null && (await real.head.call(env.BLOBS, this.key)) !== null;
  }

  /** Ce qui reste dans R2 : un contenu, quelle que soit sa clé, ou un envoi en plusieurs morceaux, qui en accepte encore un tant qu'il est ouvert. */
  async leftovers(): Promise<string[]> {
    const { objects } = await real.list.call(env.BLOBS);
    const unfinished = [...this.uploads].map(async ([uploadId, key]) => {
      const sent = real.resumeMultipartUpload.call(env.BLOBS, key, uploadId).uploadPart(1, new Uint8Array(1));
      return sent.then(() => ["un envoi en plusieurs morceaux"], () => []);
    });
    return [...objects.map(() => "un contenu"), ...(await Promise.all(unfinished)).flat()];
  }

  private async pass<T>(key: string, byObject: boolean, call: () => Promise<T>): Promise<T> {
    this.key ??= key;
    const fate = this.plan[0];
    this.plan = this.plan.slice(1);
    await this.turn(byObject);
    if (fate === "x") return this.fail();
    const result = await call();
    await this.turn(byObject);
    return fate === "?" ? this.fail() : result;
  }

  private fail(): never {
    this.broken = true;
    throw new Error(OUTAGE);
  }

  /** Attend en regardant : le runtime interdit au test de résoudre lui-même la promesse d'un objet. */
  private async turn(byObject: boolean): Promise<void> {
    if (!this.takesTurns) return;
    const turn = { byObject, come: false };
    this.waiting.push(turn);
    while (!turn.come) await scheduler.wait(0);
  }
}
