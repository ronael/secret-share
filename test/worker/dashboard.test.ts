/**
 * Le Worker du tableau de bord ne sert rien, pas même une image, à qui Cloudflare Access n'a pas
 * admis : une règle Access mal réglée doit fermer cette adresse, jamais l'ouvrir.
 */
import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectConfig } from "../../src/project/config";
import { dashboardPaths, totalsPath, type TotalsResponse } from "../../src/dashboard/protocol";
import dashboard, { DASHBOARD_HEADERS } from "../../src/dashboard/worker/index";
import { SECURITY_HEADERS } from "../../src/shared/security-headers";
import { Operations } from "../../src/worker/operations";
import { createTextSecret, JSON_HEADERS, LOCAL, openSecret, REMOTE } from "./support";

/** Les fichiers du tableau, réduits à sa page et à un script, et qui s'en sert. */
const assets = vi.fn<(request: Request) => Promise<Response>>(async (request) => {
  const { pathname } = new URL(request.url);
  return new Response(pathname, { status: pathname === "/" || pathname.startsWith("/assets/") ? 200 : 404 });
});

const dashboardEnv = {
  ASSETS: { fetch: assets },
  SERVICE: new Operations(createExecutionContext(), env),
  ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN,
  ACCESS_AUD: env.ACCESS_AUD,
  DEV_SKIP_ACCESS: "1",
} as unknown as Parameters<typeof dashboard.fetch>[1];

function ask(path: string, init: RequestInit = {}, base = LOCAL): Promise<Response> {
  return dashboard.fetch(new Request(base + path, { ...init, redirect: "manual" }), dashboardEnv);
}

const neutralize = (id: unknown, origin: string | null = LOCAL) =>
  ask(dashboardPaths.neutralize, {
    method: "POST",
    headers: { ...JSON_HEADERS, ...(origin === null ? {} : { Origin: origin }) },
    body: JSON.stringify({ id }),
  });

afterEach(() => {
  assets.mockClear();
  vi.restoreAllMocks();
});

describe("entrée du tableau de bord", () => {
  it("ne laisse rien passer sans jeton Access valide, ni page, ni fichier, ni chiffre", async () => {
    const totals = vi.spyOn(Operations.prototype, "dailyTotals");
    for (const headers of [{}, { "Cf-Access-Jwt-Assertion": "a.b.c" }]) {
      for (const path of ["/", "/assets/app-0123456789abcdef.js", totalsPath(60), dashboardPaths.site, "/n'importe-quoi"]) {
        const response = await ask(path, { headers }, REMOTE);
        expect(response.status, path).toBe(401);
        expect(response.headers.get("Cache-Control"), path).toBe("no-store");
      }
    }
    const reported = await ask(dashboardPaths.neutralize, { method: "POST", headers: { ...JSON_HEADERS, Origin: REMOTE }, body: "{}" }, REMOTE);
    expect(reported.status).toBe(401);
    expect(assets).not.toHaveBeenCalled();
    expect(totals).not.toHaveBeenCalled();
  });

  it("renvoie en HTTPS ce qui arrive en clair, sans rien servir", async () => {
    const response = await ask("/", {}, "http://tableau.example");
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("https://tableau.example/");
    expect(assets).not.toHaveBeenCalled();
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
    expect((await ask("/assets/app-0123456789abcdef.js")).headers.get("Cache-Control")).toContain("immutable");
    expect((await ask("/inconnu")).status).toBe(404);
  });
});

describe("ce que demande la page du tableau de bord", () => {
  it("rend les totaux des jours demandés", async () => {
    await createTextSecret("compté");
    const response = await ask(totalsPath(7));
    const { days } = await response.json<TotalsResponse>();
    expect(days).toHaveLength(7);
    expect(days.at(-1)?.totals?.creations).toBeGreaterThan(0);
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

  it("efface un lien signalé, d'après son seul identifiant", async () => {
    const secret = await createTextSecret("signalé");
    const response = await neutralize(secret.id);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ erased: true, reason: "attempts" });
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "attempts" });
  });

  it("refuse une demande d'effacement venue d'un autre site, ou qui ne désigne pas un secret", async () => {
    const secret = await createTextSecret("intact");
    for (const origin of [null, "https://ailleurs.example"]) expect((await neutralize(secret.id, origin)).status).toBe(403);
    for (const id of [undefined, 1, "court", `https://exemple.test/#v1.${secret.id}.cle`]) expect((await neutralize(id)).status).toBe(400);
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
  });
});
