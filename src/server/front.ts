/** Passe chaque requête HTTP reçue par Node au Worker, telle que Cloudflare la lui donnerait, et sa réponse au visiteur. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { pipeline } from "node:stream/promises";
import { say } from "./language";
import { reportFailure } from "./log";

/** L'en-tête, en minuscules, où le proxy HTTPS placé devant écrit l'adresse du visiteur ; null sans proxy. */
type AddressHeader = string | null;

/** Un proxy garde ses connexions ouvertes une minute ou deux : fermer avant lui ferait échouer la requête qu'il y envoie. */
const IDLE_MS = 3 * 60_000;
/** Le temps d'envoyer une requête entière, même un morceau de fichier par une connexion très lente. */
const REQUEST_MS = 60 * 60_000;

/** Le visiteur est parti avant la fin. */
const GONE: ReadonlySet<unknown> = new Set(["ERR_STREAM_PREMATURE_CLOSE", "ECONNRESET", "EPIPE"]);

/**
 * L'adresse du visiteur : celle de la connexion, ou la dernière que donne l'en-tête déclaré, seule
 * écrite par le proxy. Les précédentes viennent du visiteur, qui écrit ce qu'il veut.
 */
function visitorAddress({ headers, socket }: IncomingMessage, addressHeader: AddressHeader): string {
  const written = addressHeader === null ? "" : String(headers[addressHeader] ?? "");
  const last = written.slice(written.lastIndexOf(",") + 1).trim();
  return isIP(last) === 0 ? (socket.remoteAddress ?? "") : last;
}

/** La requête du Worker ; null si son adresse n'a pas de sens. */
function toRequest(incoming: IncomingMessage, addressHeader: AddressHeader): Request | null {
  const { method = "GET", url = "", headers: { host = "" } } = incoming;
  // Une adresse entière (« GET http://… »), ou un nom d'hôte bricolé, mènerait ailleurs qu'à ce chemin.
  if (!url.startsWith("/") || !/^[\w.:[\]-]+$/.test(host)) return null;
  const headers = new Headers(incoming.headers as Record<string, string>);
  headers.set("CF-Connecting-IP", visitorAddress(incoming, addressHeader));
  // Refuser un envoi n'arrête pas sa lecture, que finit `resume` plus bas.
  const body = method === "GET" || method === "HEAD" ? null : incoming.iterator({ destroyOnReturn: false });
  try {
    return new Request(`${addressHeader === null ? "http" : "https"}://${host}${url}`, { method, headers, body: body as BodyInit | null, duplex: "half" } as RequestInit);
  } catch {
    return null;
  }
}

async function reply(response: Response, outgoing: ServerResponse): Promise<void> {
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body === null || outgoing.req.method === "HEAD") {
    outgoing.end();
    await response.body?.cancel();
  } else {
    await pipeline(response.body, outgoing);
  }
}

export function createFront(answer: (request: Request) => Promise<Response>, addressHeader: AddressHeader): Server {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const request = toRequest(incoming, addressHeader);
      await reply(request === null ? new Response(null, { status: 400 }) : await answer(request), outgoing);
      // Ce qui arrive encore d'un envoi refusé se lit pour rien : un navigateur attend d'avoir tout envoyé pour lire la réponse.
      incoming.resume();
    } catch (error) {
      if (!GONE.has((error as { code?: unknown }).code)) reportFailure(say("Réponse interrompue", "Response cut short"), error);
      outgoing.destroy();
    }
  });
  server.requestTimeout = REQUEST_MS;
  server.keepAliveTimeout = IDLE_MS;
  server.timeout = IDLE_MS;
  return server;
}
