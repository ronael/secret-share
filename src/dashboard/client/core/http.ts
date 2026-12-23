/**
 * Requêtes du tableau de bord, pour les adaptateurs seulement : vers son propre Worker, et vers
 * l'API publique de GitHub. Un échec devient une `SourceError`, qui dit lequel.
 */
import { GITHUB_API } from "../../protocol";
import { SourceError } from "./problem";

/** Au-delà, mieux vaut dire que rien n'arrive. */
const TIMEOUT_MS = 15_000;

async function ask(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new SourceError({ name: "network" });
  }
}

async function jsonOf<T>(response: Response): Promise<T> {
  if (!response.ok) throw new SourceError({ name: "refused", status: response.status });
  try {
    return (await response.json()) as T;
  } catch {
    // Coupée en route, ou page d'erreur à la place du JSON.
    throw new SourceError({ name: "network" });
  }
}

/** Le Worker du tableau ; `payload` présent : la demande change quelque chose (POST). */
export async function askWorker<T>(path: string, payload?: unknown): Promise<T> {
  const response = await ask(path, {
    credentials: "same-origin",
    // Session expirée, Cloudflare Access redirige vers sa page de connexion, ou répond 401 à qui
    // porte cet en-tête : dans les deux cas, on le sait sans suivre la redirection.
    redirect: "manual",
    headers: { "X-Requested-With": "XMLHttpRequest", ...(payload === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(payload === undefined ? {} : { method: "POST", body: JSON.stringify(payload) }),
  });
  if (response.type === "opaqueredirect" || response.status === 401) throw new SourceError({ name: "session" });
  return jsonOf(response);
}

/** L'API publique de GitHub, sans jeton ni cookie. */
export async function askGithub<T>(path: string): Promise<T> {
  const response = await ask(`${GITHUB_API}${path}`, { credentials: "omit", headers: { Accept: "application/vnd.github+json" } });
  const spent = response.headers.get("X-RateLimit-Remaining") === "0";
  if (!response.ok && spent) throw new SourceError({ name: "limited", until: Number(response.headers.get("X-RateLimit-Reset")) * 1000 });
  return jsonOf(response);
}
