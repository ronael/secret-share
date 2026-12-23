/** Le tableau de bord, appelé comme le ferait Cloudflare, et la passkey de la personne qui le tient. */
import { createExecutionContext, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, vi } from "vitest";
import { type ChallengeResponse, dashboardPaths } from "../../src/dashboard/protocol";
import { writeSetup } from "../../src/dashboard/setup-link";
import { sha256 } from "../../src/dashboard/worker/digest";
import { doorkeeper } from "../../src/dashboard/worker/entrance";
import dashboard from "../../src/dashboard/worker/index";
import type { Place } from "../../src/dashboard/worker/passkey";
import { dashboardConfig } from "../../src/project/config";
import { toBase64Url } from "../../src/shared/base64url";
import { Operations } from "../../src/worker/operations";
import { SoftPasskey } from "./soft-passkey";
import { JSON_HEADERS, LOCAL, randomToken } from "./support";

type DashboardWorkerEnv = Parameters<typeof dashboard.fetch>[1];

/** Les fichiers du tableau, réduits à sa page et à un script, et qui s'en sert. */
export const files = vi.fn<(asked: Request | URL) => Promise<Response>>(async (asked) => {
  const { pathname } = new URL(asked instanceof URL ? asked : asked.url);
  if (pathname === "/") return new Response('<!doctype html><html lang="fr"><body></body></html>', { headers: { "Content-Type": "text/html; charset=utf-8" } });
  return new Response(pathname, { status: pathname.startsWith("/assets/") ? 200 : 404 });
});

export const door = () => doorkeeper(env);

/** Un tableau tout neuf, sans passkey ni session. */
export function forgetEverything(): Promise<void> {
  return runInDurableObject(door(), (_instance, { storage }) => storage.deleteAll());
}

export interface Asked extends RequestInit {
  /** Adresse du tableau ; localhost par défaut. */
  readonly base?: string;
  /** En-tête Origin ; celle du tableau par défaut, null pour l'omettre. */
  readonly origin?: string | null;
  readonly cookie?: string;
  /** Le réglage que pose `pnpm passkey` ; aucun par défaut. */
  readonly setup?: string;
}

export function ask(path: string, { base = LOCAL, origin = base, cookie, setup, ...init }: Asked = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (origin !== null) headers.set("Origin", origin);
  if (cookie !== undefined) headers.set("Cookie", cookie);
  const service = { ASSETS: { fetch: files }, SERVICE: new Operations(createExecutionContext(), env), DOORKEEPER: env.DOORKEEPER, DO_JURISDICTION: env.DO_JURISDICTION, PASSKEY_SETUP: setup };
  return dashboard.fetch(new Request(base + path, { ...init, headers, redirect: "manual" }), service as unknown as DashboardWorkerEnv);
}

export function post(path: string, payload: unknown, asked: Asked = {}): Promise<Response> {
  return ask(path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(payload), ...asked });
}

/** Un lien de création : le code qu'il porte, et ce que le Worker en sait. */
export interface Link {
  readonly code: string;
  readonly setup: string;
}

export async function newLink(): Promise<Link> {
  const code = randomToken();
  const codeHash = toBase64Url(await sha256(code));
  return { code, setup: writeSetup({ codeHash, expiresAt: Date.now() + dashboardConfig.setupLinkSeconds * 1000 }) };
}

const placeOf = (base: string): Place => ({ rpId: new URL(base).hostname, origin: base });

/** Ce que la page envoie pour créer la passkey, une fois le défi signé. */
export async function creationOf(soft: SoftPasskey, { code, setup }: Link, base = LOCAL) {
  const response = await post(dashboardPaths.challenge, { code }, { base, setup });
  expect(response.status).toBe(200);
  const { challenge } = await response.json<ChallengeResponse>();
  return { code, ...(await soft.create(challenge, placeOf(base))) };
}

/** Ce que la page envoie pour entrer. */
export async function signatureOf(soft: SoftPasskey, base = LOCAL) {
  const response = await post(dashboardPaths.challenge, {}, { base });
  expect(response.status).toBe(200);
  const { challenge } = await response.json<ChallengeResponse>();
  return soft.sign(challenge, placeOf(base));
}

/** Le cookie que garde le navigateur. */
export const cookieOf = (response: Response) => (response.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";

/** Crée la passkey du tableau, et rend de quoi s'en servir. */
export async function movedIn(base = LOCAL): Promise<{ soft: SoftPasskey; cookie: string }> {
  const [soft, link] = [await SoftPasskey.make(), await newLink()];
  const response = await post(dashboardPaths.passkey, await creationOf(soft, link, base), { base, setup: link.setup });
  expect(response.status).toBe(204);
  return { soft, cookie: cookieOf(response) };
}
