/** Les pauses de l'outil entre deux essais : assez longues pour un serveur en panne, assez courtes pour qui attend. L'horloge avance d'autant, sans attendre. */
import { createServer, type RequestListener, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Http } from "../../../src/cli/adapters/http";
import { HttpSecretServer } from "../../../src/cli/adapters/http-secrets";
import { newReaderToken, newSecretId } from "../../../src/shared/protocol";

const pauses = vi.hoisted((): number[] => []);
/** Ce que l'outil dit pouvoir attendre, à chaque fois qu'il le dit : des secondes, et si autre chose répond à la place du serveur. */
const told: [seconds: number, stray: boolean][] = [];
vi.mock("node:timers/promises", async (original) => ({
  ...(await original<typeof import("node:timers/promises")>()),
  setTimeout(pause: number) {
    pauses.push(pause);
    vi.setSystemTime(Date.now() + pause);
    return Promise.resolve();
  },
}));

beforeEach(() => {
  pauses.length = 0;
  told.length = 0;
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 24, 12) });
});
afterEach(() => void vi.useRealTimers());

/** Ouvre un secret d'un serveur qui répond ainsi. */
async function open(answer: RequestListener) {
  const web = createServer(answer);
  await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve));
  const http = new Http(`http://127.0.0.1:${(web.address() as AddressInfo).port}`, { signal: new AbortController().signal, onWaiting: (...wait) => told.push(wait) });
  try {
    return await new HttpSecretServer(http).open(newSecretId(), "jeton", newReaderToken());
  } finally {
    web.closeAllConnections();
    web.close();
  }
}
/** Ces réponses, l'une après l'autre ; les sondes, elles, réussissent. */
const inTurn = (...answers: ((response: ServerResponse) => void)[]): RequestListener => (request, response) => {
  if (request.method === "HEAD") response.end();
  else answers.shift()?.(response);
};
const opened = (response: ServerResponse) => void response.end('{"kind":"text","ciphertext":"c"}');
const down = (response: ServerResponse) => void response.writeHead(503).end();
const page = (response: ServerResponse) => void response.end("<!doctype html><title>Bienvenue</title>");
const throttled = (response: ServerResponse) => void response.writeHead(429).end("error code: 1015");

it("durent dix secondes quand Cloudflare freine la connexion : il ne la libère pas plus tôt", async () => {
  expect(await open(inTurn(throttled, throttled, opened))).toEqual({ kind: "text", ciphertext: "c" });
  expect(pauses).toEqual([10_000, 10_000]);
});

it("doublent quand le serveur est en panne, jusqu'à une demi-minute", async () => {
  await open(inTurn(down, down, down, down, down, down, down, opened));
  expect(pauses).toEqual([1000, 2000, 4000, 8000, 16_000, 30_000, 30_000]);
});

it("se disent une fois, et non à chaque essai : la même phrase reviendrait trente fois en un quart d'heure. Une autre raison se dit aussi", async () => {
  await open(inTurn(down, down, down, page, page, down, down, opened));
  expect(pauses).toHaveLength(7);
  expect(told).toEqual([[900, false], [893, true], [869, false]]);
});

it("ne reprennent plus une fois le quart d'heure passé, et l'outil ne dit pas qu'il attend encore", async () => {
  await expect(open((request, response) => (request.method === "HEAD" ? void response.end() : down(response)))).rejects.toMatchObject({ code: "unavailable" });
  // 1, 2, 4, 8, 16, puis 28 fois 30 : il reste 29 secondes.
  expect(pauses.slice(-2)).toEqual([30_000, 29_000]);
  expect(told).toEqual([[900, false]]);

  // Une première panne, une fois ce temps passé : il n'y a plus rien à attendre, ni à en dire.
  told.length = 0;
  const late = (response: ServerResponse) => {
    vi.setSystemTime(Date.now() + 900_000);
    down(response);
  };
  await expect(open(inTurn(late))).rejects.toMatchObject({ code: "unavailable" });
  expect(told).toEqual([]);
});

it("n'espacent jamais les sondes de plus de cinq secondes quand rien ne répond, et s'arrêtent à la fin du quart d'heure", async () => {
  await expect(open((request) => void request.socket.destroy())).rejects.toMatchObject({ code: "network" });
  expect(pauses.slice(0, 5)).toEqual([1000, 2000, 4000, 5000, 5000]);
  expect(Math.max(...pauses)).toBe(5000);
  // 900 secondes, moins les 7 des trois premières pauses : 178 fois 5, puis les 3 qui restent.
  expect(pauses.at(-1)).toBe(3000);
  expect(pauses.reduce((total, pause) => total + pause)).toBe(900_000);
});
