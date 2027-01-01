/** Où répond le service, et où il range ses données : de quoi le lancer, puis de quoi lui parler depuis la même machine. */
import { resolve } from "node:path";
import { say } from "./language";
import { refuse } from "./log";

const { env } = process;

const port = Number(env["PORT"] || 8787);
if (!Number.isInteger(port) || port < 0 || port > 65_535) refuse(say("PORT ne convient pas\u00a0: c'est un nombre entre 1 et 65535.", "PORT will not do: it is a number between 1 and 65535."));

export const options = {
  port,
  address: env["BIND_ADDRESS"] || "127.0.0.1",
  data: resolve(env["DATA_DIR"] || "data"),
  /** L'en-tête, en minuscules, où le proxy HTTPS placé devant écrit l'adresse du visiteur ; null sans proxy. */
  addressHeader: env["ADDRESS_HEADER"]?.toLowerCase() || null,
} as const;

/** Ce qu'on ouvre, depuis cette machine, pour joindre ce qui écoute à cette adresse. « Partout » n'en est pas une, et le service n'y répond qu'en HTTPS. */
export function addressToOpen(bound: string, listening: number): string {
  if (bound === "0.0.0.0" || bound === "::") return `http://localhost:${listening}`;
  // Une adresse IPv6 s'écrit entre crochets.
  const host = bound.includes(":") ? `[${bound}]` : bound;
  return `http://${host}:${listening}`;
}
