/**
 * Qui Cloudflare Access laisse entrer : sur la page de création quand elle est réservée, et sur
 * le tableau de bord. Access arrête déjà les autres en amont ; revérifier ici son jeton évite
 * qu'une règle mal réglée suffise à ouvrir l'une ou l'autre à tous.
 */
import { AccessKeyCache, verifyAccessJwt } from "./access";

export interface AccessEnv {
  readonly ACCESS_TEAM_DOMAIN: string;
  readonly ACCESS_AUD: string;
  /** Variable locale seulement (.dev.vars), jamais dans la configuration de wrangler. */
  readonly DEV_SKIP_ACCESS?: string;
}

const accessKeys = new AccessKeyCache();
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocal(url: URL): boolean {
  return LOCAL_HOSTS.has(url.hostname);
}

/** Développement local, déclaré comme tel : Access n'y est pas. */
export function skipsAccess(url: URL, env: Pick<AccessEnv, "DEV_SKIP_ACCESS">): boolean {
  return env.DEV_SKIP_ACCESS === "1" && isLocal(url);
}

/** Jeton Access valide, sauf en développement local explicite. */
export async function isAdmitted(request: Request, url: URL, env: AccessEnv): Promise<boolean> {
  if (skipsAccess(url, env)) return true;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (token === null) return false;
  const identity = await verifyAccessJwt(token, { teamDomain: env.ACCESS_TEAM_DOMAIN, audience: env.ACCESS_AUD }, accessKeys);
  return identity !== null;
}
