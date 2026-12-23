/**
 * Neutraliser un lien signalé : seul l'identifiant part au serveur, avec des jetons faux,
 * jusqu'à l'effacement. Ici contre un faux serveur ; que le vrai efface au dernier essai
 * raté, test/worker/text.test.ts le vérifie.
 */
import { describe, expect, it } from "vitest";
import { API, neutralize, outcome, refusal, target } from "../../scripts/neutralize.mjs";
import { projectConfig } from "../../src/project/config";
import { apiPaths, GONE_REASONS, newSecretId, SECRET_ID_HEADER } from "../../src/shared/protocol";

const ORIGIN = "https://secret.example";
const KEY = "k".repeat(43);

type Call = { url: string; init: RequestInit };

/** Comme le vrai serveur : un secret scellé s'efface au dernier jeton faux. `stubborn` : il ne s'efface jamais. */
function fakeServer(start: { sealed: boolean; reason?: string }, stubborn = false) {
  let { sealed } = start;
  let reason = start.reason;
  let attemptsLeft: number = projectConfig.limits.openAttempts;
  const calls: Call[] = [];
  const request = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith(apiPaths.status)) {
      return Response.json(sealed ? { state: "sealed", kind: "text", expiresAt: 1, size: null } : { state: "gone", ...(reason === undefined ? {} : { reason }) });
    }
    if (!sealed) return Response.json({ error: "gone", ...(reason === undefined ? {} : { reason }) }, { status: 404 });
    if (!stubborn) attemptsLeft -= 1;
    if (attemptsLeft === 0) {
      sealed = false;
      reason = "attempts";
    }
    return Response.json({ error: "bad-token", attemptsLeft }, { status: 403 });
  };
  return { request, calls };
}

describe("lien visé", () => {
  const id = newSecretId();

  it("n'en garde que l'identifiant et l'origine, jamais la clé", () => {
    for (const link of [`${ORIGIN}/#v1.${id}.${KEY}.abcd`, `${ORIGIN}/#v1.${id}.${KEY}.p.abcd`, `${ORIGIN}/%23v1.${id}.${KEY}.abcd`]) {
      const found = target(link, "https://ailleurs.example");
      expect(found).toEqual({ id, origin: ORIGIN });
      expect(JSON.stringify(found)).not.toContain(KEY);
    }
  });

  it("prend un identifiant seul sur le site par défaut, et rien d'autre", () => {
    expect(target(` ${id}\n`, ORIGIN)).toEqual({ id, origin: ORIGIN });
    for (const input of ["", "bonjour", `${ORIGIN}/`, `${ORIGIN}/#v2.${id}.${KEY}.abcd`, id.slice(1)]) {
      expect(target(input, ORIGIN), input).toBeNull();
    }
  });

  it("renvoie au tableau de bord pour une demande de secret, qu'aucun jeton faux n'annule", () => {
    for (const link of [`${ORIGIN}/#d1.${id}.${KEY}.abcd`, `${ORIGIN}/%23r1.${id}.${KEY}.abcd`]) {
      expect(target(link, ORIGIN), link).toBeNull();
      expect(refusal(link), link).toMatch(/tableau de bord|dashboard/);
    }
    expect(refusal("bonjour")).not.toMatch(/tableau de bord|dashboard/);
  });

  it("parle à l'API comme la page", () => {
    expect(API).toEqual({ status: apiPaths.status, open: apiPaths.open, header: SECRET_ID_HEADER });
  });
});

describe("neutralisation", () => {
  it("efface un secret scellé avec des jetons faux, tous différents, venus du site lui-même", async () => {
    const id = newSecretId();
    const { request, calls } = fakeServer({ sealed: true });
    const result = await neutralize(ORIGIN, id, request);
    expect(result.after).toEqual({ state: "gone", reason: "attempts" });
    expect(outcome(result).ok).toBe(true);
    const opens = calls.filter(({ url }) => url === ORIGIN + apiPaths.open);
    expect(opens).toHaveLength(projectConfig.limits.openAttempts);
    const tokens = opens.map(({ init }) => (JSON.parse(String(init.body)) as { token: string }).token);
    expect(new Set(tokens).size).toBe(tokens.length);
    for (const { init } of calls) expect(new Headers(init.headers).get(SECRET_ID_HEADER)).toBe(id);
    for (const { init } of opens) expect(new Headers(init.headers).get("Origin")).toBe(ORIGIN);
  });

  it("ne touche à rien quand le secret n'attend plus", async () => {
    for (const reason of [...GONE_REASONS, undefined]) {
      const { request, calls } = fakeServer(reason === undefined ? { sealed: false } : { sealed: false, reason });
      const result = await neutralize(ORIGIN, newSecretId(), request);
      expect(calls.map(({ url }) => url)).toEqual([ORIGIN + apiPaths.status]);
      expect(outcome(result).ok).toBe(true);
      // Chaque raison a sa phrase ; « jamais existé » ne vaut que si le serveur n'en sait rien.
      expect(outcome(result).text.includes("jamais existé") || outcome(result).text.includes("never existed"), reason).toBe(reason === undefined);
    }
  });

  it("dit quand le serveur ne l'efface pas, sans insister sans fin", async () => {
    const { request, calls } = fakeServer({ sealed: true }, true);
    const result = await neutralize(ORIGIN, newSecretId(), request);
    expect(outcome(result).ok).toBe(false);
    expect(calls.filter(({ url }) => url === ORIGIN + apiPaths.open).length).toBeLessThanOrEqual(projectConfig.limits.openAttempts + 1);
  });

  it("s'arrête sur une réponse qu'il ne comprend pas", async () => {
    const request = async (input: RequestInfo | URL): Promise<Response> =>
      String(input).endsWith(apiPaths.status)
        ? Response.json({ state: "sealed", kind: "text", expiresAt: 1, size: null })
        : Response.json({ error: "rate-limited" }, { status: 429 });
    await expect(neutralize(ORIGIN, newSecretId(), request)).rejects.toThrow(/429/);
  });
});
