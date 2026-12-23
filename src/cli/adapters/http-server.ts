import { request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { text } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import { ApiError, type ApiErrorCode, errorFor, NETWORK_PROBE_PATH } from "../../client/core/http";
import type { SendEvents } from "../../client/features/create/ports";
import { cliConfig, projectConfig } from "../../project/config/index";
import {
  apiPaths,
  type CreatedResponse,
  type NewFileRequest,
  type NewTextRequest,
  type OpenRequest,
  type OpenResponse,
  type ReceivedRequest,
  type ReceivedResponse,
  secretHeader,
  type StartedFileResponse,
  type StatusResponse,
  type WithdrawRequest,
} from "../../shared/protocol";
import { receiveWindowSeconds } from "../../shared/receive-window";
import type { SecretServer } from "../ports";

/** Le réseau coupé ne se dit pas toujours : sans un octet pendant ce temps, on le tient pour coupé. */
const SILENCE_MS = 30_000;
/** Une sonde, elle, ne porte rien : sa réponse est immédiate, ou ne viendra pas. */
const PROBE_SILENCE_MS = 5000;
/** Entre deux sondes, au plus. */
const PROBE_PAUSE_MS = 5000;
/** Avant de recommencer, au plus : un serveur en panne n'a pas besoin qu'on insiste. */
const RETRY_PAUSE_MS = 30_000;
/** Comme le navigateur (features/create/adapters/http-uploader.ts), pour ce qu'on envoie. */
const SENDS = 3;
const SEND_PATIENCE_MS = 60_000;
/** Un morceau part par tranches, pour que l'avancement se voie sur une connexion lente. */
const SLICE_BYTES = 256 * 1024;

const RETRYABLE: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>(["network", "unavailable"]);

interface Demand {
  method: "GET" | "HEAD" | "POST" | "PUT";
  path: string;
  headers?: OutgoingHttpHeaders;
  body?: Uint8Array;
  onSent?: ((bytes: number) => void) | undefined;
  silenceMs?: number;
}

/** Combien de fois recommencer, et jusqu'à quand attendre que le serveur réponde de nouveau. */
interface Patience {
  sends: number;
  until: () => number;
}

const SENDING: Patience = { sends: SENDS, until: () => Date.now() + SEND_PATIENCE_MS };

/** Un secret ouvert se redemande tant que le serveur veut bien le redonner. */
function receiving(seconds: number): Patience {
  const end = Date.now() + seconds * 1000;
  return { sends: Number.POSITIVE_INFINITY, until: () => end };
}

export interface ServerOptions {
  /** Ctrl+C. */
  signal: AbortSignal;
  /** Le serveur ne répond plus, et on attend son retour (vrai) ; il répond de nouveau (faux). */
  onWaiting: (waiting: boolean) => void;
  /** La première pause avant de recommencer ; les suivantes doublent. */
  pauseMs?: number;
  silenceMs?: number;
}

const json = (path: string, payload: unknown, headers: OutgoingHttpHeaders = {}): Demand => ({
  method: "POST",
  path,
  headers: { ...headers, "Content-Type": "application/json" },
  body: new TextEncoder().encode(JSON.stringify(payload)),
});

/** La réponse n'est pas arrivée ; `cause` dit pourquoi, quand le système le sait. */
function networkError(cause?: unknown): ApiError {
  const error = new ApiError("network", 0);
  error.cause = cause;
  return error;
}

/**
 * Le serveur d'une instance, sur le réseau : les mêmes demandes que les adaptateurs du navigateur
 * (src/client/features, dossiers adapters). `fetch` ne dit ni où en est un envoi, ni que le réseau
 * se tait ; les modules de Node, si.
 *
 * Il insiste plus que le navigateur là où renoncer perdrait un secret : personne ne peut ici
 * cliquer sur « Réessayer », et le jeton de lecture disparaît avec le programme.
 */
export class HttpSecretServer implements SecretServer {
  readonly #origin: string;
  readonly #options: ServerOptions;

  constructor(origin: string, options: ServerOptions) {
    this.#origin = origin;
    this.#options = options;
  }

  createText(request: NewTextRequest): Promise<CreatedResponse> {
    return this.#askJson(json(apiPaths.newText, request));
  }

  startFile(request: NewFileRequest): Promise<StartedFileResponse> {
    return this.#askJson(json(apiPaths.newFile, request));
  }

  async uploadPart(id: string, partNumber: number, bytes: Uint8Array, _signal?: AbortSignal, { onSent }: SendEvents = {}): Promise<void> {
    const headers = { ...secretHeader(id), "Content-Type": "application/octet-stream" };
    const part: Demand = { method: "PUT", path: apiPaths.filePart(partNumber), headers, body: bytes, onSent };
    await this.#insist(SENDING, () => this.#askText(part));
  }

  completeFile(id: string): Promise<CreatedResponse> {
    return this.#insist(SENDING, () => this.#askJson({ method: "POST", path: apiPaths.fileComplete, headers: secretHeader(id) }));
  }

  status(id: string): Promise<StatusResponse> {
    return this.#askJson({ method: "GET", path: apiPaths.status, headers: secretHeader(id) });
  }

  /** La réponse perdue, le secret reste ouvert à ce seul programme, qui redemande avec le même jeton de lecture. */
  open(id: string, token: string, readerToken: string): Promise<OpenResponse> {
    const demand = json(apiPaths.open, { token, readerToken } satisfies OpenRequest, secretHeader(id));
    return this.#insist(receiving(projectConfig.limits.receiveWindowSeconds), () => this.#askJson(demand));
  }

  /** Coupé en route, le téléchargement repart du début ; `onChunk` ne reçoit que la suite. */
  async download(id: string, readerToken: string, size: number, onChunk: (chunk: Uint8Array) => Promise<void>): Promise<void> {
    const headers = { ...secretHeader(id), Authorization: `Bearer ${readerToken}` };
    let delivered = 0;
    await this.#insist(receiving(receiveWindowSeconds(size)), async () => {
      const chunks = (await this.#ask({ method: "GET", path: apiPaths.download, headers })) as AsyncIterable<Uint8Array>;
      let position = 0;
      for await (const chunk of orNetworkError(chunks)) {
        const fresh = chunk.subarray(Math.max(delivered - position, 0));
        position += chunk.length;
        if (fresh.length === 0) continue;
        delivered += fresh.length;
        await onChunk(fresh);
      }
      // Un intermédiaire peut couper net, sans erreur.
      if (position < size) throw networkError();
    });
  }

  async received(id: string, readerToken: string): Promise<boolean> {
    const demand = json(apiPaths.received, { readerToken } satisfies ReceivedRequest, secretHeader(id));
    return (await this.#askJson<ReceivedResponse>(demand)).erased;
  }

  withdraw(id: string, followToken: string): Promise<StatusResponse> {
    return this.#askJson(json(apiPaths.withdraw, { followToken } satisfies WithdrawRequest, secretHeader(id)));
  }

  /** Recommence une demande que le serveur peut recevoir deux fois sans dommage, si la réponse n'arrive pas. */
  async #insist<T>({ sends, until }: Patience, attempt: () => Promise<T>): Promise<T> {
    const { signal, onWaiting, pauseMs = 1000 } = this.#options;
    for (let tries = 1; ; tries++) {
      try {
        return await attempt();
      } catch (error) {
        const passing = error instanceof ApiError && RETRYABLE.has(error.code);
        if (signal.aborted || tries >= sends || !passing) throw error;
        onWaiting(true);
        const back = await this.#answersAgain(Math.min(pauseMs * 2 ** (tries - 1), RETRY_PAUSE_MS), until());
        onWaiting(false);
        if (!back) throw error;
      }
    }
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

  async #askText(demand: Demand): Promise<string> {
    return text(orNetworkError(await this.#ask(demand)));
  }

  async #askJson<T>(demand: Demand): Promise<T> {
    const body = await this.#askText(demand);
    try {
      return JSON.parse(body) as T;
    } catch (error) {
      throw networkError(error);
    }
  }

  async #ask(demand: Demand): Promise<IncomingMessage> {
    const response = await this.#exchange(demand);
    const status = response.statusCode ?? 0;
    if (status >= 200 && status < 300) return response;
    const body = await text(response).catch(() => "");
    // Le Worker ne redirige jamais l'API : c'est une autre adresse, ou Cloudflare Access.
    throw status >= 300 && status < 400 ? new ApiError("session-expired", status) : errorFor(status, body);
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

/** Le corps d'une réponse, coupé en route, est une erreur réseau comme une autre. */
async function* orNetworkError(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  try {
    yield* chunks;
  } catch (error) {
    throw networkError(error);
  }
}
