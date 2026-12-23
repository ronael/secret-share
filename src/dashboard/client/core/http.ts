/**
 * Requêtes du tableau de bord, pour les adaptateurs seulement : vers son propre Worker, et vers
 * l'API publique de GitHub. Un échec devient une `SourceError`, qui dit lequel.
 */
import { GITHUB_API } from "../../protocol";
import { refusedWith, SourceError } from "./problem";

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
  // C'est fait, et il n'y a rien à en dire.
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    // Coupée en route, ou page d'erreur à la place du JSON.
    throw new SourceError({ name: "network" });
  }
}

/** Une demande au Worker du tableau ; `payload` présent : elle change quelque chose (POST). */
export type WorkerClient = <T>(path: string, payload?: unknown) => Promise<T>;

export const askWorker: WorkerClient = async (path, payload) => {
  const change = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
  return jsonOf(await ask(path, { credentials: "same-origin", ...(payload === undefined ? {} : change) }));
};

/** La même, pour le tableau ouvert : là, un 401 dit que la session est finie. */
export function createWorkerClient(onSessionOver: () => void): WorkerClient {
  return async (path, payload) => {
    try {
      return await askWorker(path, payload);
    } catch (error) {
      if (refusedWith(error) === 401) onSessionOver();
      throw error;
    }
  };
}

/** L'API publique de GitHub, sans jeton ni cookie. */
export async function askGithub<T>(path: string): Promise<T> {
  const response = await ask(`${GITHUB_API}${path}`, { credentials: "omit", headers: { Accept: "application/vnd.github+json" } });
  const spent = response.headers.get("X-RateLimit-Remaining") === "0";
  if (!response.ok && spent) throw new SourceError({ name: "limited", until: Number(response.headers.get("X-RateLimit-Reset")) * 1000 });
  return jsonOf(response);
}
