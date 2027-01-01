/**
 * Le stockage R2 du Worker, dans un dossier : un fichier par contenu chiffré.
 *
 * Tout s'écrit d'abord dans `drafts/`, attend le disque, puis prend sa place d'un renommage : un
 * contenu est là en entier, ou pas du tout, même si le service s'arrête net au milieu.
 */
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import lifecycle from "../../r2-lifecycle.json" with { type: "json" };

/** Ce que dit R2 quand l'envoi s'arrête en route : le Worker le reconnaît, et n'y voit pas une panne. */
const CONNECTION_LOST = "Network connection lost.";

const isMissing = (error: unknown) => error instanceof Error && "code" in error && error.code === "ENOENT";

/** La réponse, ou null si le fichier, ou son dossier, n'existe pas. */
export async function unlessMissing<T>(asked: Promise<T>): Promise<T | null> {
  try {
    return await asked;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Attend que le disque ait noté les fichiers ajoutés ou retirés d'un dossier. Windows ne le propose pas. */
async function syncFolder(folder: string): Promise<void> {
  if (process.platform === "win32") return;
  const handle = await open(folder);
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Le corps d'une requête ; s'il s'arrête en route, l'erreur est celle de R2. */
async function* received(body: AsyncIterable<Uint8Array>) {
  try {
    yield* body;
  } catch {
    throw new Error(CONNECTION_LOST);
  }
}

async function* joined(files: readonly string[]) {
  for (const file of files) yield* createReadStream(file);
}

export class FileBucket {
  private readonly contents: string;
  private readonly uploads: string;
  private readonly drafts: string;

  constructor(folder: string) {
    this.contents = join(folder, "contents");
    this.uploads = join(folder, "uploads");
    this.drafts = join(folder, "drafts");
  }

  /** Prépare les dossiers. Un brouillon laissé par un arrêt net ne servira plus : il s'efface. */
  async prepare(): Promise<void> {
    await rm(this.drafts, { recursive: true, force: true });
    for (const folder of [this.contents, this.uploads, this.drafts]) await mkdir(folder, { recursive: true });
  }

  /**
   * Le dernier filet, comme la règle de cycle de vie du bucket : efface ce qui a dépassé l'âge que
   * fixe r2-lifecycle.json, donc ce qu'aucun secret ne réclame plus.
   */
  async sweep(): Promise<void> {
    for (const { deleteObjectsTransition, abortMultipartUploadsTransition } of lifecycle.rules) {
      await this.dropOlder(this.contents, deleteObjectsTransition.condition.maxAge);
      await this.dropOlder(this.uploads, abortMultipartUploadsTransition.condition.maxAge);
    }
  }

  async put(key: string, content: Uint8Array): Promise<void> {
    await this.write(this.pathOf(key), content);
  }

  async get(key: string) {
    const file = await unlessMissing(open(this.pathOf(key)));
    if (file === null) return null;
    // Déjà ouvert, il se lit jusqu'au bout, même effacé entre-temps.
    const body = Readable.toWeb(file.createReadStream()) as ReadableStream<Uint8Array>;
    return { size: (await file.stat()).size, body, arrayBuffer: () => new Response(body).arrayBuffer() };
  }

  async head(key: string): Promise<{ size: number } | null> {
    const found = await unlessMissing(stat(this.pathOf(key)));
    return found === null ? null : { size: found.size };
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
    await syncFolder(this.contents);
  }

  async createMultipartUpload(_key: string): Promise<{ uploadId: string }> {
    const uploadId = randomUUID();
    await mkdir(join(this.uploads, uploadId));
    return { uploadId };
  }

  resumeMultipartUpload(key: string, uploadId: string) {
    const folder = join(this.uploads, uploadId);
    return {
      /** Un morceau renvoyé remplace le précédent, une fois arrivé en entier. */
      uploadPart: async (partNumber: number, body: AsyncIterable<Uint8Array>) => {
        await this.write(join(folder, String(partNumber)), received(body));
        return { partNumber, etag: String(partNumber) };
      },
      complete: async (parts: readonly { partNumber: number }[]) => {
        const path = this.pathOf(key);
        await this.write(path, joined(parts.map(({ partNumber }) => join(folder, String(partNumber)))));
        await rm(folder, { recursive: true, force: true });
        return { size: (await stat(path)).size };
      },
      abort: () => rm(folder, { recursive: true, force: true }),
    };
  }

  /** `t/…` ou `f/…` : la barre s'encode, pour que tous les contenus tiennent dans un seul dossier. */
  private pathOf(key: string): string {
    return join(this.contents, encodeURIComponent(key));
  }

  private async write(path: string, content: Uint8Array | AsyncIterable<Uint8Array>): Promise<void> {
    const draft = join(this.drafts, randomUUID());
    try {
      await writeFile(draft, content, { flag: "wx", flush: true });
      await rename(draft, path);
    } catch (error) {
      await rm(draft, { force: true });
      throw error;
    }
    await syncFolder(dirname(path));
  }

  private async dropOlder(folder: string, seconds: number): Promise<void> {
    for (const name of await readdir(folder)) {
      const path = join(folder, name);
      const found = await unlessMissing(stat(path));
      if (found !== null && Date.now() - found.mtimeMs > seconds * 1000) await rm(path, { recursive: true, force: true });
    }
  }
}
