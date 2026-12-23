/**
 * L'entrée du tableau de bord : une passkey, et rien d'autre. Ni mot de passe, ni e-mail, ni compte
 * chez un tiers. Ces demandes sont les seules qui se passent de session ; le portier (./doorkeeper.ts)
 * décide, et ce fichier traduit entre lui et la page.
 */
import { dashboardConfig } from "../../project/config/index";
import { fromBase64Url } from "../../shared/base64url";
import { isToken } from "../../shared/protocol";
import { HttpError, isSameOrigin, jsonResponse, readJson } from "../../worker/http";
import { inJurisdiction } from "../../worker/objects";
import { type ChallengeResponse, dashboardPaths } from "../protocol";
import { readSetup } from "../setup-link";
import type { CreateResult, Doorkeeper, EnterResult } from "./doorkeeper";

/** `PASSKEY_SETUP` : posé par `pnpm passkey`, absent tant qu'aucun lien de création n'a servi (../setup-link.ts). */
export type EntranceEnv = Pick<DashboardEnv, "DOORKEEPER" | "DO_JURISDICTION"> & { readonly PASSKEY_SETUP?: string };

/** Il n'y en a qu'un : une seule personne tient le service. */
export function doorkeeper(env: EntranceEnv): DurableObjectStub<Doorkeeper> {
  return inJurisdiction(env, env.DOORKEEPER).getByName("dashboard");
}

/**
 * Le cookie de session. En HTTPS, son préfixe oblige le navigateur à ne l'accepter que de cette
 * adresse et à ne l'envoyer qu'à elle, donc jamais au site public. Safari le refuserait en local.
 */
const cookieName = (url: URL) => (url.protocol === "https:" ? "__Host-dashboard" : "dashboard");

function sessionCookie(url: URL, token: string, seconds: number): string {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${cookieName(url)}=${token}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure}`;
}

function sessionToken(request: Request, url: URL): string | null {
  const start = `${cookieName(url)}=`;
  const cookies = (request.headers.get("Cookie") ?? "").split("; ");
  const token = cookies.find((cookie) => cookie.startsWith(start))?.slice(start.length);
  return isToken(token) ? token : null;
}

/** Cette demande vient-elle d'un navigateur qui a montré la passkey ? */
export async function isAdmitted(request: Request, url: URL, env: EntranceEnv): Promise<boolean> {
  const token = sessionToken(request, url);
  return token !== null && doorkeeper(env).isOpen(token);
}

/** Le corps d'une demande, dont chaque champ est vérifié à la lecture. */
async function readFields(request: Request) {
  const fields = ((await readJson(request)) ?? {}) as Readonly<Record<string, unknown>>;
  const text = (name: string): string => {
    const value = fields[name];
    if (typeof value !== "string") throw new HttpError("invalid-request");
    return value;
  };
  const bytes = (name: string): Uint8Array<ArrayBuffer> => {
    const value = text(name);
    try {
      return fromBase64Url(value);
    } catch {
      throw new HttpError("invalid-request");
    }
  };
  return { has: (name: string) => fields[name] !== undefined, text, bytes };
}

/** La page qui demande : Cloudflare n'appelle ce Worker que pour l'adresse du tableau (wrangler.dashboard.jsonc). */
const placeOf = (url: URL) => ({ rpId: url.hostname, origin: url.origin });

/** Un défi pour entrer ou, avec le code d'un lien de création, pour créer la passkey. */
async function challenge(request: Request, url: URL, env: EntranceEnv): Promise<Response> {
  const { has, text } = await readFields(request);
  const door = doorkeeper(env);
  const asked = has("code") ? await door.challengeToCreate(text("code"), readSetup(env.PASSKEY_SETUP)) : await door.challengeToEnter();
  if (asked === null) throw new HttpError("not-found");
  return jsonResponse({ challenge: asked, rpId: placeOf(url).rpId } satisfies ChallengeResponse);
}

async function enter(request: Request, url: URL, env: EntranceEnv): Promise<Response> {
  const { text, bytes } = await readFields(request);
  const signed = { id: text("id"), authenticatorData: bytes("authenticatorData"), clientData: bytes("clientData"), signature: bytes("signature") };
  return answer(await doorkeeper(env).enter(signed, placeOf(url)), url);
}

async function create(request: Request, url: URL, env: EntranceEnv): Promise<Response> {
  const { text, bytes } = await readFields(request);
  const created = { attestation: bytes("attestation"), clientData: bytes("clientData") };
  return answer(await doorkeeper(env).create(text("code"), readSetup(env.PASSKEY_SETUP), created, placeOf(url)), url);
}

/** Une session s'ouvre, ou la page saura pourquoi non : passkey ou lien qui ne valent plus (404), réponse refusée (403). */
function answer(result: EnterResult | CreateResult, url: URL): Response {
  if (result.status === "refused") throw new HttpError("forbidden");
  if (result.status !== "open") throw new HttpError("not-found");
  return new Response(null, { status: 204, headers: { "Set-Cookie": sessionCookie(url, result.token, dashboardConfig.sessionSeconds) } });
}

/** Ferme la session des deux côtés : chez le portier, et dans le navigateur. */
async function leave(request: Request, url: URL, env: EntranceEnv): Promise<Response> {
  const token = sessionToken(request, url);
  if (token !== null) await doorkeeper(env).leave(token);
  return new Response(null, { status: 204, headers: { "Set-Cookie": sessionCookie(url, "", 0) } });
}

const ACTIONS: Readonly<Record<string, (request: Request, url: URL, env: EntranceEnv) => Promise<Response>>> = {
  [dashboardPaths.challenge]: challenge,
  [dashboardPaths.enter]: enter,
  [dashboardPaths.passkey]: create,
  [dashboardPaths.leave]: leave,
};

/** Répond à une demande de l'entrée ; null si celle-ci n'en est pas une. */
export async function entrance(request: Request, url: URL, env: EntranceEnv): Promise<Response | null> {
  const action = request.method === "POST" ? ACTIONS[url.pathname] : undefined;
  if (action === undefined) return null;
  if (!isSameOrigin(request, url)) throw new HttpError("forbidden");
  return action(request, url, env);
}
