/**
 * Vérification du jeton Cloudflare Access (JWT RS256) posé dans l'en-tête
 * `Cf-Access-Jwt-Assertion`. Access protège déjà la création en amont ; cette
 * vérification évite qu'une règle mal réglée suffise à ouvrir la création à tous.
 */
import { fromBase64Url } from "../shared/base64url";

export interface AccessSettings {
  /** Ex. « mon-equipe.cloudflareaccess.com ». */
  readonly teamDomain: string;
  /** Étiquette « aud » de l'application Access. */
  readonly audience: string;
}

export interface AccessIdentity {
  readonly subject: string;
  readonly email: string | null;
}

interface RsaJwk {
  readonly kid: string;
  readonly kty: string;
  readonly n: string;
  readonly e: string;
}

export type KeyFetcher = (teamDomain: string) => Promise<readonly RsaJwk[]>;

const TEAM_DOMAIN_PATTERN = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
/** Tolérance d'horloge, en secondes. */
const CLOCK_SKEW_SECONDS = 60;
const KEYS_TTL_MS = 60 * 60 * 1000;
const KEYS_REFRESH_MIN_MS = 30 * 1000;

export const fetchAccessKeys: KeyFetcher = async (teamDomain) => {
  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Clés Access indisponibles (${response.status})`);
  const body = (await response.json()) as { keys?: unknown };
  if (!Array.isArray(body.keys)) throw new Error("Réponse Access inattendue");
  return body.keys.filter(
    (key): key is RsaJwk =>
      typeof key === "object" &&
      key !== null &&
      typeof (key as RsaJwk).kid === "string" &&
      (key as RsaJwk).kty === "RSA" &&
      typeof (key as RsaJwk).n === "string" &&
      typeof (key as RsaJwk).e === "string",
  );
};

/** Clés publiques en cache, par domaine d'équipe. */
export class AccessKeyCache {
  private keys = new Map<string, CryptoKey>();
  private fetchedAt = 0;
  private teamDomain = "";

  constructor(private readonly fetchKeys: KeyFetcher = fetchAccessKeys) {}

  async get(teamDomain: string, kid: string, now: number): Promise<CryptoKey | null> {
    const stale = teamDomain !== this.teamDomain || now - this.fetchedAt > KEYS_TTL_MS;
    const unknownButRefreshable = !this.keys.has(kid) && now - this.fetchedAt > KEYS_REFRESH_MIN_MS;
    if (stale || unknownButRefreshable) await this.refresh(teamDomain, now);
    return this.keys.get(kid) ?? null;
  }

  private async refresh(teamDomain: string, now: number): Promise<void> {
    const jwks = await this.fetchKeys(teamDomain);
    const keys = new Map<string, CryptoKey>();
    for (const jwk of jwks) {
      keys.set(
        jwk.kid,
        await crypto.subtle.importKey(
          "jwk",
          { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
          { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
          false,
          ["verify"],
        ),
      );
    }
    this.keys = keys;
    this.fetchedAt = now;
    this.teamDomain = teamDomain;
  }
}

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(fromBase64Url(part)));
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Renvoie l'identité portée par un jeton valide, ou null. */
export async function verifyAccessJwt(
  token: string,
  settings: AccessSettings,
  keys: AccessKeyCache,
  now = Date.now(),
): Promise<AccessIdentity | null> {
  if (!TEAM_DOMAIN_PATTERN.test(settings.teamDomain) || settings.audience === "") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [encodedHeader = "", encodedPayload = "", encodedSignature = ""] = parts;
  const header = decodeJson(encodedHeader);
  const payload = decodeJson(encodedPayload);
  if (header === null || payload === null) return null;
  // Seul RS256 est accepté : un jeton « alg: none » ou HS256 est refusé d'emblée.
  if (header.alg !== "RS256" || typeof header.kid !== "string") return null;

  let signature: Uint8Array<ArrayBuffer>;
  try {
    signature = fromBase64Url(encodedSignature);
  } catch {
    return null;
  }
  const key = await keys.get(settings.teamDomain, header.kid, now);
  if (key === null) return null;
  const signed = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signed))) return null;

  const seconds = now / 1000;
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(settings.audience)) return null;
  if (payload.iss !== `https://${settings.teamDomain}`) return null;
  if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < seconds) return null;
  if (typeof payload.nbf === "number" && payload.nbf - CLOCK_SKEW_SECONDS > seconds) return null;
  if (typeof payload.sub !== "string" || payload.sub === "") return null;
  return { subject: payload.sub, email: typeof payload.email === "string" ? payload.email : null };
}
