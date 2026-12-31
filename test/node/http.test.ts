/**
 * Ce que font les adaptateurs HTTP quand la connexion lâche, avant, pendant ou après une réponse,
 * et ce que le client comprend d'une réponse refusée.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NETWORK_PROBE_PATH, send } from "../../src/client/core/http";
import { HttpAnswerDesk } from "../../src/client/features/answer/adapters/http-answer-desk";
import { HttpRequestKeeper } from "../../src/client/features/ask/adapters/http-request-keeper";
import { HttpSecretUploader, NETWORK_WAIT_MS } from "../../src/client/features/create/adapters/http-uploader";
import { HttpSecretFollower } from "../../src/client/features/follow/adapters/http-follower";
import { HttpSecretFetcher } from "../../src/client/features/open/adapters/http-fetcher";
import { projectConfig } from "../../src/project/config";
import { apiPaths, newReaderToken, newSecretId, SECRET_ID_HEADER } from "../../src/shared/protocol";

type Answer = () => Promise<Response>;

const answers = (body: unknown, status = 200): Answer => () => Promise.resolve(Response.json(body, { status }));
const cutBefore: Answer = () => Promise.reject(new TypeError("Failed to fetch"));
const FILE = { "Content-Type": "application/octet-stream" };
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
    const probe = answers({}, 404);
    const requests = network(cutBefore, probe, answers({ error: "unavailable" }, 503), answers(created, 201));
    const done = new HttpSecretUploader().completeFile(id);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await done).toEqual(created);
    expect(requests.map(({ path }) => path)).toEqual([apiPaths.fileComplete, NETWORK_PROBE_PATH, apiPaths.fileComplete, apiPaths.fileComplete]);
  });

  it("laisse passer un frein de quelques secondes avant de renvoyer", async () => {
    const throttled: Answer = () => Promise.resolve(new Response("error code: 1015", { status: 429 }));
    const requests = network(throttled, answers(created, 201));
    const done = new HttpSecretUploader().completeFile(id);
    await vi.advanceTimersByTimeAsync(9000);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await done).toEqual(created);
  });

  it("attend le retour du réseau sans rien renvoyer, et ne dépense qu'un essai par coupure", async () => {
    // Une coupure d'une demi-minute, puis une autre, brève : chaque fois, l'envoi repart au retour du réseau.
    const outage = Array<Answer>(7).fill(cutBefore);
    const requests = network(cutBefore, ...outage, answers({}), cutBefore, answers({}), answers(created, 201));
    const waits: boolean[] = [];
    const done = new HttpSecretUploader().completeFile(id, undefined, { onWaiting: (waiting) => waits.push(waiting) });
    await vi.advanceTimersByTimeAsync(NETWORK_WAIT_MS);
    expect(await done).toEqual(created);
    const sent = requests.filter(({ path }) => path === apiPaths.fileComplete);
    expect(sent).toHaveLength(3);
    for (const { path, init } of requests.filter((request) => request.path === NETWORK_PROBE_PATH)) {
      expect(init, path).toMatchObject({ method: "HEAD", cache: "no-store" });
    }
    expect(waits).toEqual([true, false, true, false]);
  });

  it("n'insiste pas quand le serveur refuse, ni plus d'une minute quand le réseau se tait", async () => {
    const refused = network(answers({ error: "gone" }, 404));
    await expect(new HttpSecretUploader().completeFile(id)).rejects.toMatchObject({ code: "gone" });
    expect(refused).toHaveLength(1);

    const silent = network();
    const waits: boolean[] = [];
    let settled = false;
    const failed = new HttpSecretUploader().completeFile(id, undefined, { onWaiting: (waiting) => waits.push(waiting) }).finally(() => {
      settled = true;
    });
    // oxlint-disable-next-line vitest/valid-expect -- attendue plus bas : le refus doit avoir son écouteur avant que les minuteurs avancent.
    const checked = expect(failed).rejects.toMatchObject({ code: "network" });
    await vi.advanceTimersByTimeAsync(NETWORK_WAIT_MS - 1000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    await checked;
    // Rien n'est reparti pendant la coupure : seules les sondes ont tenté leur chance.
    expect(silent.filter(({ path }) => path === apiPaths.fileComplete)).toHaveLength(1);
    expect(waits).toEqual([true, false]);
  });

  it("s'arrête aussitôt qu'on annule, même en attendant le réseau", async () => {
    network();
    const controller = new AbortController();
    // oxlint-disable-next-line vitest/valid-expect -- attendue plus bas, une fois l'envoi annulé.
    const failed = expect(new HttpSecretUploader().completeFile(id, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(5000);
    controller.abort(new DOMException("Envoi annulé", "AbortError"));
    await failed;
  });

  it("ne crée jamais deux fois un secret de sa propre initiative", async () => {
    const requests = network();
    const request = { tokenHash: newReaderToken(), followHash: newReaderToken(), ttlSeconds: 3600, ciphertext: "" };
    await expect(new HttpSecretUploader().createText(request)).rejects.toMatchObject({ code: "network" });
    expect(requests).toHaveLength(1);
  });

  it("prend une réponse coupée en route pour une erreur réseau, pas pour un secret abîmé", async () => {
    network(cutDuring);
    await expect(new HttpSecretFetcher().open(id, newReaderToken(), newReaderToken())).rejects.toMatchObject({ name: "ApiError", code: "network" });
  });

  it("prend la page d'un intermédiaire, à la place d'un fichier, pour une coupure : le fichier n'est pas abîmé, il est à redemander", async () => {
    const page: Answer = () => Promise.resolve(new Response("<html>Identifiez-vous</html>", { headers: { "Content-Type": "text/html" } }));
    network(page);
    const receive = vi.fn<(chunk: Uint8Array) => Promise<void>>(async () => {});
    await expect(new HttpSecretFetcher().download(id, newReaderToken(), 10, receive)).rejects.toMatchObject({ name: "ApiError", code: "network" });
    expect(receive).not.toHaveBeenCalled();
  });

  it("prend un fichier arrivé trop court, même sans erreur, pour une coupure", async () => {
    const chunks: number[] = [];
    const receive = async (chunk: Uint8Array) => void chunks.push(chunk.length);
    const answer: Answer = () => Promise.resolve(new Response(new Uint8Array(10), { headers: FILE }));
    network(answer, answer);
    await expect(new HttpSecretFetcher().download(id, newReaderToken(), 11, receive)).rejects.toMatchObject({ code: "network" });
    await new HttpSecretFetcher().download(id, newReaderToken(), 10, receive);
    expect(chunks).toEqual([10, 10]);
  });

  it("ne fait pas venir la suite d'un fichier que la page ne peut plus garder", async () => {
    const stopped = vi.fn<() => void>();
    const endless = new ReadableStream({ pull: (controller) => controller.enqueue(new Uint8Array(10)), cancel: stopped });
    network(() => Promise.resolve(new Response(endless, { headers: FILE })));
    const full = new Error("plus de place");
    await expect(new HttpSecretFetcher().download(id, newReaderToken(), 1000, () => Promise.reject(full))).rejects.toBe(full);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it("confirme la réception même si la page se ferme aussitôt", async () => {
    const requests = network(answers({ erased: true }));
    expect(await new HttpSecretFetcher().received(id, newReaderToken())).toBe(true);
    expect(requests).toMatchObject([{ path: apiPaths.received, init: { method: "POST", keepalive: true } }]);
  });
});

describe("identifiant d'un secret ou d'une demande", () => {
  it("part dans un en-tête, jamais dans l'adresse, qui finit dans des journaux", async () => {
    const id = newSecretId();
    const token = newReaderToken();
    const [secret, sending, followed, answering, asking] = [new HttpSecretFetcher(), new HttpSecretUploader(), new HttpSecretFollower(), new HttpAnswerDesk(), new HttpRequestKeeper()];
    const calls = [
      () => secret.status(id),
      () => secret.open(id, newReaderToken(), token),
      () => secret.received(id, token),
      () => sending.completeFile(id),
      () => followed.status(id),
      () => followed.withdraw(id, token),
      () => answering.status(id),
      () => answering.answer(id, { token, answer: "" }),
      () => answering.withdraw(id, token),
      () => answering.unlock(id, token),
      () => asking.collect(id, token),
      () => asking.cancel(id, token),
      () => asking.keepSpareKey(id, { token, kind: "passkey", spareKey: "" }),
    ];
    const requests = network(...calls.map(() => answers({})), () => Promise.resolve(new Response("", { headers: FILE })));
    for (const call of calls) await call();
    await secret.download(id, token, 0, async () => {});
    expect(requests).toHaveLength(calls.length + 1);
    for (const { path, init } of requests) {
      expect(path).not.toContain(id);
      expect(new Headers(init.headers).get(SECRET_ID_HEADER), path).toBe(id);
    }
  });

  it("de même pour chaque morceau d'un fichier, que n'envoie pas fetch", async () => {
    const id = newSecretId();
    const headers = new Headers();
    const paths: string[] = [];
    class Upload extends EventTarget {
      readonly status = 204;
      readonly upload = new EventTarget();
      open = (_method: string, path: string) => paths.push(path);
      setRequestHeader = (name: string, value: string) => headers.set(name, value);
      send = () => this.dispatchEvent(new Event("load"));
    }
    vi.stubGlobal("XMLHttpRequest", Upload);
    await new HttpSecretUploader().uploadPart(id, 3, new Uint8Array(1));
    expect(paths).toEqual(["/api/new/file/parts/3"]);
    expect(headers.get(SECRET_ID_HEADER)).toBe(id);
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

  it("ne prend pas un frein de quelques secondes pour le quota du jour : les deux sont des 429 de Cloudflare", async () => {
    const page = (text: string): Answer => () => Promise.resolve(new Response(text, { status: 429 }));
    // Cloudflare écrit le numéro de l'erreur en HTML ou en une ligne, selon ce que la demande accepte.
    for (const text of ['<h1>Error</h1><span class="cf-error-code">1015</span>', "<title>Error 1015</title>", "error code: 1015"]) {
      expect((await errorFrom(page(text))).code, text).toBe("throttled");
    }
    // Un 1015 qui n'est pas ce numéro, comme dans l'adresse du visiteur, ne compte pas.
    for (const text of ["<title>Error 1027</title>", "error code: 1027", "Your IP: 2001:db8:1015::1", ""]) {
      expect((await errorFrom(page(text))).code, text).toBe("quota");
    }
  });

  it("reconnaît le refus d'une connexion qui a eu sa part de la journée ; un code plus récent qu'elle se lit comme le quota du jour", async () => {
    expect((await errorFrom(answers({ error: "line-limit" }, 429))).code).toBe("line-limit");
    // Une page ouverte avant une mise en ligne dit ainsi de revenir le lendemain, ce qui reste vrai.
    expect((await errorFrom(answers({ error: "later-limit" }, 429))).code).toBe("quota");
  });

  it("lit un 403 sans JSON comme un refus du pare-feu, sans parler de session quand la création est ouverte", async () => {
    expect((await errorFrom(() => Promise.resolve(new Response("<html>Blocked</html>", { status: 403 })))).code).toBe(projectConfig.creation === "public" ? "blocked" : "session-expired");
  });

  it("distingue une réponse qui n'arrive pas", async () => {
    expect((await errorFrom(cutBefore)).code).toBe("network");
  });
});
