/** Ce que sert le Worker du tableau de bord à qui est entré (./entrance.test.ts dit comment). */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DASHBOARD_HEADERS } from "../../src/dashboard/headers";
import { dashboardPaths, totalsPath, type TotalsResponse } from "../../src/dashboard/protocol";
import { projectConfig } from "../../src/project/config";
import { SECURITY_HEADERS } from "../../src/shared/security-headers";
import { Operations } from "../../src/worker/operations";
import { ask as askStranger, type Asked, cookieOf, files, movedIn, post, signatureOf } from "./dashboard-support";
import type { SoftPasskey } from "./soft-passkey";
import { call, createTextSecret, JSON_HEADERS, LOCAL, openSecret, postJson, REMOTE } from "./support";

let soft: SoftPasskey;
let cookie: string;
beforeAll(async () => {
  ({ soft, cookie } = await movedIn());
});

const ask = (path: string, asked: Asked = {}) => askStranger(path, { cookie, ...asked });

const neutralize = (id: unknown, origin: string | null = LOCAL) =>
  askStranger(dashboardPaths.neutralize, { cookie, method: "POST", origin, headers: JSON_HEADERS, body: JSON.stringify({ id }) });

afterEach(() => {
  files.mockClear();
  vi.restoreAllMocks();
});

describe("page du tableau de bord", () => {
  it("renvoie en HTTPS ce qui arrive en clair, sans rien servir", async () => {
    const response = await askStranger("/", { base: "http://tableau.example" });
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("https://tableau.example/");
    expect(files).not.toHaveBeenCalled();
  });

  it("garde les protections du site, et n'ajoute que le droit d'interroger GitHub", async () => {
    const response = await ask("/");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, no-transform");
    for (const [name, value] of Object.entries(DASHBOARD_HEADERS)) expect(response.headers.get(name), name).toBe(value);
    const { "Content-Security-Policy": policy, ...others } = DASHBOARD_HEADERS;
    const { "Content-Security-Policy": publicPolicy, ...publicOthers } = SECURITY_HEADERS;
    expect(others).toEqual(publicOthers);
    expect(policy?.replace(" https://api.github.com;", ";")).toBe(publicPolicy);
    expect(publicPolicy).not.toContain("github");
  });
});

describe("ce que demande la page du tableau de bord", () => {
  it("rend les totaux des jours demandés : une date et des nombres, rien qui dise quel secret", async () => {
    await createTextSecret("compté");
    const response = await ask(totalsPath(7));
    // Ni gardés par le navigateur, ni lisibles d'une autre adresse : ces en-têtes, et aucun de plus.
    const expected = new Headers({ ...DASHBOARD_HEADERS, "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" });
    expect(Object.fromEntries(response.headers)).toEqual(Object.fromEntries(expected));
    const { days } = await response.json<TotalsResponse>();
    expect(days).toHaveLength(7);
    expect(days.at(-1)?.totals?.creations).toBeGreaterThan(0);
    const count = expect.any(Number);
    const endings = { opened: count, expired: count, withdrawn: count, attempts: count };
    const failures = { create: count, open: count, download: count, other: count };
    const checks = { creations: count, requests: count, bytes: count, endings };
    // Ici, Cloudflare ne donne aucun pays.
    const countries = { XX: count };
    expect(days.at(-1)).toEqual({ day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), totals: { creations: count, requests: count, bytes: count, endings, failures, calls: count, checks, countries } });
  });

  it("n'existe qu'ici : le site public ne connaît aucune de ces adresses", async () => {
    for (const path of Object.values(dashboardPaths)) {
      for (const { response, json } of [await call(path), await postJson(path, {})]) {
        expect([response.status, json()], path).toEqual([404, { error: "not-found" }]);
      }
    }
  });

  it("dit si le site répond, et comment, sans le laisser attendre", async () => {
    const fetched = vi.spyOn(globalThis, "fetch");
    fetched.mockResolvedValueOnce(new Response("page"));
    expect(await (await ask(dashboardPaths.site)).json()).toEqual({ answers: true, status: 200 });
    expect(String(fetched.mock.calls[0]?.[0])).toBe(`https://${projectConfig.domain}/`);
    fetched.mockResolvedValueOnce(new Response("en panne", { status: 522 }));
    expect(await (await ask(dashboardPaths.site)).json()).toEqual({ answers: false, status: 522 });
    fetched.mockRejectedValueOnce(new DOMException("trop long", "TimeoutError"));
    expect(await (await ask(dashboardPaths.site)).json()).toEqual({ answers: false, status: null });
  });

  it("ne laisse d'une erreur, dans les journaux, que son type : ni message, ni adresse, ni cookie", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(Operations.prototype, "dailyTotals").mockRejectedValueOnce(new TypeError("un message, et ce qu'il contient"));
    const response = await ask(totalsPath(1), { base: REMOTE, cookie: `__Host-${cookie}` });
    expect([response.status, await response.json()]).toEqual([503, { error: "unavailable" }]);
    expect(logged.mock.calls).toEqual([["Erreur inattendue", "TypeError"]]);
  });

  it("efface un lien signalé, d'après son seul identifiant", async () => {
    const secret = await createTextSecret("signalé");
    const response = await neutralize(secret.id);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ erased: true, reason: "attempts" });
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "attempts" });
  });

  it("n'efface plus rien une fois la session fermée, même pour une demande commencée avant", async () => {
    const secret = await createTextSecret("signalé trop tard");
    const lost = cookieOf(await post(dashboardPaths.enter, await signatureOf(soft)));
    // Le corps n'arrive qu'après la fermeture, depuis un autre appareil : un voleur choisirait ce moment.
    const body = new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          expect((await askStranger(dashboardPaths.leave, { cookie: lost, method: "POST" })).status).toBe(204);
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ id: secret.id })));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const late = await askStranger(dashboardPaths.neutralize, { cookie: lost, method: "POST", headers: JSON_HEADERS, body });
    expect([late.status, await late.json()]).toEqual([401, { error: "unauthorized" }]);
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
  });

  it("refuse une demande d'effacement venue d'un autre site, ou qui ne désigne pas un secret", async () => {
    const secret = await createTextSecret("intact");
    for (const origin of [null, "https://ailleurs.example"]) expect((await neutralize(secret.id, origin)).status).toBe(403);
    for (const id of [undefined, 1, "court", `https://exemple.test/#v1.${secret.id}.cle`]) expect((await neutralize(id)).status).toBe(400);
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
  });
});
