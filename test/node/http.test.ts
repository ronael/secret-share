/**
 * Ce que font les adaptateurs HTTP quand la connexion lâche, avant, pendant ou après une réponse,
 * et ce que le client comprend d'une réponse refusée.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, send } from "../../src/client/core/http";
import { HttpSecretUploader } from "../../src/client/features/create/adapters/http-uploader";
import { HttpSecretFetcher } from "../../src/client/features/open/adapters/http-fetcher";
import { projectConfig } from "../../src/project/config";
import { apiPaths, newReaderToken, newSecretId, SECRET_ID_HEADER } from "../../src/shared/protocol";

type Answer = () => Promise<Response>;

const answers = (body: unknown, status = 200): Answer => () => Promise.resolve(Response.json(body, { status }));
const cutBefore: Answer = () => Promise.reject(new TypeError("Failed to fetch"));
/** Les en-têtes arrivent, puis la connexion lâche au milieu du corps. */
const cutDuring: Answer = async () =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"kind":"te'));
        controller.error(new TypeError("network error"));
      },
    }),
  );

/** Le réseau : une réponse par requête, dans cet ordre ; rend les requêtes faites. */
function network(...script: Answer[]): { path: string; init: RequestInit }[] {
  const requests: { path: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", (path: string, init: RequestInit) => {
    requests.push({ path, init });
    return (script[requests.length - 1] ?? cutBefore)();
  });
  return requests;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("connexion qui lâche", () => {
  const id = newSecretId();
  const created = { id, expiresAt: 1 };

  it("redemande la fin d'un envoi, sans renvoyer le fichier", async () => {
    const requests = network(cutBefore, answers({ error: "unavailable" }, 503), answers(created, 201));
    const done = new HttpSecretUploader().completeFile(id);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await done).toEqual(created);
    expect(requests.map(({ path }) => path)).toEqual(Array(3).fill(apiPaths.fileComplete));
  });

  it("n'insiste pas quand le serveur refuse, ni sans fin quand il se tait", async () => {
    const refused = network(answers({ error: "gone" }, 404));
    await expect(new HttpSecretUploader().completeFile(id)).rejects.toMatchObject({ code: "gone" });
    expect(refused).toHaveLength(1);

    const silent = network();
    const failed = expect(new HttpSecretUploader().completeFile(id)).rejects.toMatchObject({ code: "network" });
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
    expect(silent).toHaveLength(3);
  });

  it("ne crée jamais deux fois un secret de sa propre initiative", async () => {
    const requests = network();
    const request = { tokenHash: newReaderToken(), ttlSeconds: 3600, ciphertext: "" };
    await expect(new HttpSecretUploader().createText(request)).rejects.toMatchObject({ code: "network" });
    expect(requests).toHaveLength(1);
  });

  it("prend une réponse coupée en route pour une erreur réseau, pas pour un secret abîmé", async () => {
    network(cutDuring);
    await expect(new HttpSecretFetcher().open(id, newReaderToken(), newReaderToken())).rejects.toMatchObject({ name: "ApiError", code: "network" });
  });

  it("prend un fichier arrivé trop court, même sans erreur, pour une coupure", async () => {
    const chunks: number[] = [];
    const receive = async (chunk: Uint8Array) => void chunks.push(chunk.length);
    const answer: Answer = () => Promise.resolve(new Response(new Uint8Array(10)));
    network(answer, answer);
    await expect(new HttpSecretFetcher().download(id, newReaderToken(), 11, receive)).rejects.toMatchObject({ code: "network" });
    await new HttpSecretFetcher().download(id, newReaderToken(), 10, receive);
    expect(chunks).toEqual([10, 10]);
  });

  it("confirme la réception même si la page se ferme aussitôt", async () => {
    const requests = network(answers({ erased: true }));
    expect(await new HttpSecretFetcher().received(id, newReaderToken())).toBe(true);
    expect(requests).toMatchObject([{ path: apiPaths.received, init: { method: "POST", keepalive: true } }]);
  });
});

describe("identifiant du secret", () => {
  it("part dans un en-tête, jamais dans l'adresse, qui finit dans des journaux", async () => {
    const id = newSecretId();
    const requests = network(
      answers({ state: "gone" }),
      answers({ kind: "file", size: 1 }),
      () => Promise.resolve(new Response(new Uint8Array(1))),
      answers({ erased: true }),
      answers({ id, expiresAt: 1 }, 201),
    );
    const page = newReaderToken();
    const fetcher = new HttpSecretFetcher();
    await fetcher.status(id);
    await fetcher.open(id, newReaderToken(), page);
    await fetcher.download(id, page, 1, async () => {});
    await fetcher.received(id, page);
    await new HttpSecretUploader().completeFile(id);
    expect(requests).toHaveLength(5);
    for (const { path, init } of requests) {
      expect(path).not.toContain(id);
      expect(new Headers(init.headers).get(SECRET_ID_HEADER), path).toBe(id);
    }
  });
});

describe("réponse refusée", () => {
  async function errorFrom(answer: Answer): Promise<ApiError> {
    network(answer);
    const error = await send(apiPaths.status, {}).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }

  it("garde le code et les essais restants que le Worker donne en JSON", async () => {
    const error = await errorFrom(answers({ error: "bad-token", attemptsLeft: 2 }, 403));
    expect([error.code, error.attemptsLeft]).toEqual(["bad-token", 2]);
  });

  it("lit un 429 sans JSON comme le quota du jour de Cloudflare", async () => {
    expect((await errorFrom(() => Promise.resolve(new Response("<html>1015</html>", { status: 429 })))).code).toBe("quota");
  });

  it("lit un 403 sans JSON comme un refus du pare-feu, sans parler de session quand la création est ouverte", async () => {
    expect(projectConfig.creation).toBe("public");
    expect((await errorFrom(() => Promise.resolve(new Response("<html>Blocked</html>", { status: 403 })))).code).toBe("blocked");
  });

  it("distingue une réponse qui n'arrive pas", async () => {
    expect((await errorFrom(cutBefore)).code).toBe("network");
  });
});
