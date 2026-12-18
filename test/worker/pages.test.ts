import { describe, expect, it } from "vitest";
import { call, postJson, randomToken, REMOTE } from "./support";

const SOME_ID = "AAAAAAAAAAAAAAAAAAAAAA";

function expectSecurityHeaders(response: Response) {
  const csp = response.headers.get("Content-Security-Policy") ?? "";
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("require-trusted-types-for 'script'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(response.headers.get("X-Frame-Options")).toBe("DENY");
  expect(response.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
}

describe("pages et en-têtes", () => {
  it("sert la page d'accueil sans cache, avec toutes les protections", async () => {
    const { response, body } = await call("/");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(response.headers.get("Cache-Control")).toBe("no-store, no-transform");
    expect(response.headers.has("Strict-Transport-Security")).toBe(false);
    expect(new TextDecoder().decode(body)).toContain('<script type="module" src="/assets/app.js">');
    expectSecurityHeaders(response);
  });

  it("ajoute HSTS en HTTPS", async () => {
    const { response } = await call("/", { base: REMOTE });
    expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains; preload");
  });

  it("sert les fichiers statiques avec revalidation", async () => {
    const { response } = await call("/assets/app.js");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-cache, no-transform");
    expectSecurityHeaders(response);
  });

  it("répond 404, protégé, à une adresse inconnue", async () => {
    const page = await call("/introuvable");
    expect(page.response.status).toBe(404);
    expectSecurityHeaders(page.response);
    const api = await call("/api/inconnu");
    expect(api.response.status).toBe(404);
    expect(api.json()).toEqual({ error: "not-found" });
    expect((await call("/", { method: "PUT" })).response.status).toBe(404);
  });

  it("répond à HEAD sur la page d'accueil", async () => {
    expect((await call("/", { method: "HEAD" })).response.status).toBe(200);
  });
});

describe("création réservée", () => {
  it("ouvre la page de création en local seulement quand le développement l'autorise", async () => {
    expect((await call("/new")).response.status).toBe(200);
    const remote = await call("/new", { base: REMOTE });
    expect(remote.response.status).toBe(401);
    expectSecurityHeaders(remote.response);
  });

  it("refuse de créer sans jeton Access hors de localhost", async () => {
    const { response, json } = await postJson("/api/new/text", {}, { base: REMOTE });
    expect(response.status).toBe(401);
    expect(json()).toEqual({ error: "unauthorized" });
  });

  it("refuse un faux jeton Access", async () => {
    const { response } = await postJson(
      "/api/new/text",
      {},
      { base: REMOTE, headers: { "Content-Type": "application/json", "Cf-Access-Jwt-Assertion": "a.b.c" } },
    );
    expect(response.status).toBe(401);
  });
});

describe("requêtes d'un autre site", () => {
  it("refuse une ouverture sans en-tête Origin ou venue d'ailleurs", async () => {
    const payload = { token: randomToken() };
    expect((await postJson(`/api/open/${SOME_ID}`, payload, { origin: null })).response.status).toBe(403);
    expect((await postJson(`/api/open/${SOME_ID}`, payload, { origin: "https://ailleurs.example" })).response.status).toBe(
      403,
    );
  });
});

describe("validation des corps JSON", () => {
  it("refuse un autre type de contenu, un JSON invalide et un corps trop long", async () => {
    const wrongType = await call(`/api/open/${SOME_ID}`, { method: "POST", body: "{}" });
    expect(wrongType.response.status).toBe(400);
    const broken = await call(`/api/open/${SOME_ID}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    expect(broken.response.status).toBe(400);
    const huge = await postJson(`/api/open/${SOME_ID}`, { token: "x".repeat(300 * 1024) });
    expect(huge.response.status).toBe(413);
  });

  it("refuse un jeton mal formé", async () => {
    expect((await postJson(`/api/open/${SOME_ID}`, { token: "court" })).response.status).toBe(400);
  });
});
