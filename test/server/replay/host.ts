/** Pour chaque fichier de test rejoué : le service de src/server, sur un dossier de données à lui, et ce que le runtime de Cloudflare offre aux tests. */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import type { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scheduler } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { env } from "cloudflare:workers";
import { afterAll } from "vitest";
import { readAssets } from "../../../src/server/assets";
import { FileBucket } from "../../../src/server/files";
import type { ObjectHost } from "../../../src/server/objects";
import { openService } from "../../../src/server/service";
import { SecretBox } from "../../worker/main";

const folder = await mkdtemp(join(tmpdir(), "service-"));
const service = await openService(folder, await readAssets(fileURLToPath(new URL("../../../dist/client", import.meta.url))));
afterAll(() => rm(folder, { recursive: true, force: true }));

export const objects: ObjectHost = service.objects;
export const database = (objects as unknown as { database: DatabaseSync }).database;

/** Ce que seuls des tests demandent à R2 : la liste des contenus, et un morceau donné d'un bloc. */
class AskedBucket extends FileBucket {
  async list(): Promise<{ objects: { key: string }[] }> {
    return { objects: (await readdir(join(folder, "contents"))).map((name) => ({ key: decodeURIComponent(name) })) };
  }

  override async createMultipartUpload(key: string) {
    const { uploadId } = await super.createMultipartUpload(key);
    return { uploadId, ...this.resumeMultipartUpload(key, uploadId) };
  }

  override resumeMultipartUpload(key: string, uploadId: string) {
    const upload = super.resumeMultipartUpload(key, uploadId);
    return {
      ...upload,
      async uploadPart(partNumber: number, body: Uint8Array | AsyncIterable<Uint8Array>) {
        if (!(body instanceof Uint8Array)) return upload.uploadPart(partNumber, body);
        const sent = (async function* () {
          yield body;
        })();
        // Les mots de R2, quand l'envoi est fini ou abandonné.
        return upload.uploadPart(partNumber, sent).catch((error: unknown) => {
          throw new Error("The specified multipart upload does not exist.", { cause: error });
        });
      },
    };
  }
}
Object.setPrototypeOf(service.bucket, AskedBucket.prototype);

// L'objet des tests, qui compte ce qu'il finit après avoir répondu (test/worker/main.ts), prend la place de celui du site.
Object.assign(service.env, { SECRET_BOX: objects.namespace("SecretBox", SecretBox) });
// Le même réglage que vitest.worker.config.ts.
Object.assign(env, service.env, { DEV_SKIP_ACCESS: "1" });

/** Le nom de chaque objet que désigne un test. */
const names = new WeakMap<object, string>();
for (const binding of ["SECRET_BOX", "DAILY_BUDGET"] as const) {
  const namespace = service.env[binding] as unknown as { get: (id: string) => object };
  const get = (id: string) => {
    const stub = namespace.get(id);
    names.set(stub, id);
    return stub;
  };
  Object.assign(env, { [binding]: { ...namespace, get } });
}
export const nameOf = (stub: object) => names.get(stub) ?? "";

/** Une requête comme celles que reçoit un Worker : `cf` dit ce que Cloudflare sait du visiteur, et un corps peut être un flux. */
class WorkerRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    // Node veut qu'une requête dont le corps est un flux le dise ; le runtime de Cloudflare, non.
    super(input, { duplex: "half", ...init } as RequestInit);
    Object.assign(this, { cf: init?.cf });
  }
}
Object.assign(globalThis, { Request: WorkerRequest, scheduler });

/**
 * Cloudflare calcule une empreinte sur-le-champ ; Node la confie à un autre fil, et deux demandées
 * ensemble finissent parfois à l'envers. Des tests disent qui gagne de deux appels du même tour :
 * ici, elles finissent donc dans l'ordre.
 */
const digest = crypto.subtle.digest.bind(crypto.subtle);
let previous: Promise<unknown> = Promise.resolve();
Object.assign(crypto.subtle, {
  digest(...args: Parameters<typeof digest>) {
    const mine = digest(...args);
    const turn = previous.then(() => mine);
    previous = turn.catch(() => undefined);
    return turn;
  },
});
