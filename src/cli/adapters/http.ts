import { request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { text } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import { ApiError, type ApiErrorCode, errorFor, NETWORK_PROBE_PATH } from "../../client/core/http";
import { cliConfig, projectConfig } from "../../project/config/index";
import { nextUtcDay } from "../../shared/day";
import { GONE_REASONS, isEncryptedFile, REQUEST_GONE_REASONS } from "../../shared/protocol";

/** Le réseau coupé ne se dit pas toujours : sans un octet pendant ce temps, on le tient pour coupé. */
const SILENCE_MS = 30_000;
/** Une sonde, elle, ne porte rien : sa réponse est immédiate, ou ne viendra pas. */
const PROBE_SILENCE_MS = 5000;
/** Entre deux sondes, au plus. */
const PROBE_PAUSE_MS = 5000;
/** Avant de recommencer, au plus : un serveur en panne n'a pas besoin qu'on insiste. */
const RETRY_PAUSE_MS = 30_000;
/** Un morceau part par tranches, pour que l'avancement se voie sur une connexion lente. */
const SLICE_BYTES = 256 * 1024;
/** Une réponse, hors téléchargement : pas plus que ce que le Worker lit d'une demande. Le plus long texte chiffré en prend le tiers. */
const ANSWER_MAX_BYTES = projectConfig.limits.jsonBodyMaxBytes;

/** Pourquoi un secret, ou une demande, n'est plus là : ce que cet outil sait en dire. */
const REASONS: ReadonlySet<unknown> = new Set([...GONE_REASONS, ...REQUEST_GONE_REASONS]);

/** Sans réponse, ou en panne : le serveur a pu faire ce qu'on lui demandait. Les autres erreurs disent qu'il ne l'a pas fait. */
const UNANSWERED: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>(["network", "unavailable"]);
const RETRYABLE: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>([...UNANSWERED, "throttled"]);

/**
 * Autre chose que le service a répondu : un autre site à cette adresse, la page de connexion d'un Wi-Fi, un filtre.
 * Cela ne dit rien de ce que le service a fait, ni de ce qu'il garde.
 */
class StrayAnswer extends ApiError {}
/** Ces refus-là, sans être du Worker, disent qu'on est à la bonne adresse : Cloudflare parle pour lui. */
const FROM_CLOUDFLARE: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>(["quota", "throttled", "unavailable"]);

function refusal(status: number, body: string): ApiError {
  // Le Worker ne redirige jamais l'API : c'est une autre adresse, ou Cloudflare Access.
  if (status >= 300 && status < 400) return new StrayAnswer("session-expired", status);
  const error = errorFor(status, body);
  // Le Worker dit toujours, dans un objet, pourquoi il refuse.
  return FROM_CLOUDFLARE.has(error.code) || /^\s*\{/.test(body) ? error : new StrayAnswer(error.code, status);
}

export interface Demand {
  method: "GET" | "HEAD" | "POST" | "PUT";
  path: string;
  headers?: OutgoingHttpHeaders;
  body?: Uint8Array;
  onSent?: ((bytes: number) => void) | undefined;
  silenceMs?: number;
}

/** Combien de fois recommencer, et jusqu'à quand attendre que le serveur réponde de nouveau. */
export interface Patience {
  sends: number;
  until: () => number;
  /** Ce qu'on demande est déjà ouvert, à ce seul programme. */
  opened?: boolean;
}

/** Comme le navigateur (features/create/adapters/http-uploader.ts), pour ce qu'on envoie. */
export const SENDING: Patience = { sends: 3, until: () => Date.now() + 60_000 };

export interface HttpOptions {
  /** Ctrl+C. */
  signal: AbortSignal;
  /**
   * Le serveur ne répond plus, et on attend son retour ce nombre de secondes au plus. `stray` : autre chose répond à sa
   * place. Une même demande ne le redit que si cela change, et non à chaque essai.
   */
  onWaiting: (seconds: number, stray: boolean) => void;
  /** La première pause avant de recommencer ; les suivantes doublent. */
  pauseMs?: number;
  silenceMs?: number;
}

export const json = (path: string, payload: unknown, headers: OutgoingHttpHeaders = {}): Demand => ({
  method: "POST",
  path,
  headers: { ...headers, "Content-Type": "application/json" },
  body: new TextEncoder().encode(JSON.stringify(payload)),
});

/** La réponse n'est pas arrivée ; `cause` dit pourquoi, quand le système le sait. */
export function networkError(cause?: unknown): ApiError {
  const error = new ApiError("network", 0);
  error.cause = cause;
  return error;
}

/**
 * Le réseau, jusqu'à une instance du service. `fetch` ne dit ni où en est un envoi, ni que le
 * réseau se tait ; les modules de Node, si.
 */
export class Http {
  readonly #origin: string;
  readonly #options: HttpOptions;

  constructor(origin: string, options: HttpOptions) {
    this.#origin = origin;
    this.#options = options;
  }

  /**
   * Recommence une demande que le serveur peut recevoir deux fois sans dommage, si la réponse n'arrive pas.
   * Un refus ne vaut que pour l'essai refusé : sa `cause` est alors celui, avant lui, qui est resté sans réponse.
   * Le service a pu y faire ce qu'on demandait : lui seul peut dire ensuite que c'est fini.
   */
  async insist<T>(patience: Patience, attempt: () => Promise<T>): Promise<T> {
    let unanswered: ApiError | undefined;
    let told: boolean | undefined;
    for (let tries = 1; ; tries++) {
      try {
        return await attempt();
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (UNANSWERED.has(error.code)) unanswered = error;
        else error.cause = unanswered;
        const maybeDone = patience.opened === true || unanswered !== undefined;
        const passing = RETRYABLE.has(error.code) || (maybeDone && (error instanceof StrayAnswer || error.code === "quota"));
        if (tries >= patience.sends || !passing || !(await this.#comesBack(patience, error, tries, told))) throw error;
        told = error instanceof StrayAnswer;
      }
    }
  }

  /** Après cet essai raté, attend que le serveur réponde de nouveau ; faux s'il faut renoncer. `told` : ce qu'on a déjà dit de cette attente. */
  async #comesBack({ until }: Patience, error: ApiError, tries: number, told?: boolean): Promise<boolean> {
    const { signal, onWaiting, pauseMs = 1000 } = this.#options;
    // La fin d'abord : l'heure lue ensuite ne fait pas annoncer deux minutes au lieu d'une.
    const [end, now] = [until(), Date.now()];
    const left = Math.ceil((end - now) / 1000);
    if (signal.aborted || left <= 0) return false;
    // Les requêtes du jour, une fois épuisées, ne reviennent qu'à minuit UTC.
    if (error.code === "quota" && nextUtcDay(now) >= end) return false;
    const stray = error instanceof StrayAnswer;
    if (stray !== told) onWaiting(left, stray);
    // Cloudflare freine une connexion dix secondes d'un coup : inutile de revenir plus tôt.
    const pause = pauseMs * (error.code === "throttled" ? 10 : 2 ** (tries - 1));
    return this.#answersAgain(Math.min(pause, RETRY_PAUSE_MS), end);
  }

  async askJson<T>(demand: Demand): Promise<T> {
    const response = await this.#accepted(demand);
    const body = await text(atMost(ANSWER_MAX_BYTES, response));
    // Le service répond par un objet, même coupé en route.
    if (/^\s*[^\s{]/.test(body)) throw new StrayAnswer("network", response.statusCode ?? 0);
    try {
      // Une raison inventée depuis, par un serveur plus récent que cet outil, est comme une raison absente.
      return JSON.parse(body, (name, value: unknown) => (name === "reason" && !REASONS.has(value) ? undefined : value)) as T;
    } catch (error) {
      throw networkError(error);
    }
  }

  async askText(demand: Demand): Promise<string> {
    return text(atMost(ANSWER_MAX_BYTES, await this.#accepted(demand)));
  }

  /** Un fichier chiffré, à mesure qu'il arrive. Coupé en route, c'est une erreur réseau comme une autre. */
  async askFile(demand: Demand, maxBytes: number): Promise<AsyncIterable<Uint8Array>> {
    const response = await this.#accepted(demand);
    if (isEncryptedFile(response.headers["content-type"])) return atMost(maxBytes, response);
    response.destroy();
    throw new StrayAnswer("network", response.statusCode ?? 0);
  }

  /** Le début d'une réponse, si le serveur accepte la demande ; sinon, l'erreur qu'il en dit. */
  async #accepted(demand: Demand): Promise<IncomingMessage> {
    const response = await this.#exchange(demand);
    const status = response.statusCode ?? 0;
    if (status >= 200 && status < 300) return response;
    throw refusal(status, await text(atMost(ANSWER_MAX_BYTES, response)).catch(() => ""));
  }

  /** Attend, puis demande au serveur s'il répond, de plus en plus espacé. Rien d'autre ne repart avant. */
  async #answersAgain(firstPause: number, until: number): Promise<boolean> {
    for (let pause = firstPause; ; pause = Math.min(pause * 2, PROBE_PAUSE_MS)) {
      const left = until - Date.now();
      if (left <= 0) return false;
      await delay(Math.min(pause, left), undefined, { signal: this.#options.signal });
      if (await this.#answers()) return true;
    }
  }

  /** Toute réponse, même une erreur, dit que le réseau passe. */
  async #answers(): Promise<boolean> {
    try {
      const response = await this.#exchange({ method: "HEAD", path: NETWORK_PROBE_PATH, silenceMs: PROBE_SILENCE_MS });
      response.resume();
      return true;
    } catch {
      return false;
    }
  }

  /** Envoie une demande, et attend le début de la réponse. */
  #exchange({ method, path, headers, body, onSent, silenceMs = this.#options.silenceMs ?? SILENCE_MS }: Demand): Promise<IncomingMessage> {
    const url = new URL(path, this.#origin);
    const writes = method === "POST" || method === "PUT";
    return new Promise((resolve, reject) => {
      const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
        method,
        signal: this.#options.signal,
        timeout: silenceMs,
        // Écrit ici, sinon NODE_TLS_REJECT_UNAUTHORIZED=0, posée pour un autre outil, ferait accepter tout certificat.
        rejectUnauthorized: true,
        headers: {
          ...headers,
          "User-Agent": `${cliConfig.command}/${cliConfig.version}`,
          // Le Worker refuse une écriture demandée depuis la page d'un autre site, d'après cet
          // en-tête que tout navigateur pose. Ici, aucune page ne parle à la place de la personne.
          ...(writes ? { Origin: this.#origin, "Content-Length": body?.length ?? 0 } : {}),
        },
      });
      request.on("response", resolve);
      request.on("error", (error) => reject(networkError(error)));
      // Fermée sans réponse ni erreur : le serveur a voulu parler autre chose que HTTP.
      request.on("close", () => reject(networkError()));
      request.on("timeout", () => request.destroy(Object.assign(new Error("Le serveur se tait"), { code: "ETIMEDOUT" })));
      let sent = 0;
      const send = () => {
        const slice = body?.subarray(sent, sent + SLICE_BYTES) ?? new Uint8Array(0);
        if (slice.length === 0) {
          request.end();
          return;
        }
        request.write(slice, (error) => {
          if (error) return; // L'événement « error » le dit aussi.
          sent += slice.length;
          onSent?.(sent);
          send();
        });
      };
      send();
    });
  }
}

/** Un lien mène où veut qui l'a fait : une instance piégée pourrait répondre sans fin, et remplir la mémoire. */
async function* atMost(maxBytes: number, response: IncomingMessage): AsyncGenerator<Uint8Array> {
  let left = maxBytes;
  try {
    for await (const chunk of response as AsyncIterable<Uint8Array>) {
      left -= chunk.length;
      if (left < 0) throw new ApiError("too-large", response.statusCode ?? 0);
      yield chunk;
    }
  } catch (error) {
    throw error instanceof ApiError ? error : networkError(error);
  }
}
