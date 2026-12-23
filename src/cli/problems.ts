/** Ce qu'on dit d'une erreur, et le code de sortie qui va avec. */
import { ApiError } from "../client/core/http";
import { CryptoError } from "../crypto";
import type { GoneReason } from "../shared/protocol";
import { EXIT, EXIT_FOR_GONE, Failure } from "./exit";
import type { Messages } from "./messages/index";
import { systemCode } from "./system-code";

/** Un écran du site, dit en deux lignes. */
export function sentence({ lead, soft, body }: { lead: string; soft: string; body: string }): string {
  return `${lead} ${soft}\n${body}`;
}

/** Il n'y a plus de secret à lire. `reason` null : le serveur n'en a pas trace. */
export function goneFailure(reason: GoneReason | null, { site }: Messages): Failure {
  const known = reason ?? "unknown";
  return new Failure(EXIT_FOR_GONE[known], sentence(site.open.end({ name: "gone", reason: known })));
}

/** Node lit un fichier au fur et à mesure, et refuse la suite s'il a changé depuis. */
function isChangedFile(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotReadableError";
}

function serverFailure(error: ApiError, texts: Messages): Failure {
  const { site, server } = texts;
  switch (error.code) {
    case "gone":
      return goneFailure(error.reason, texts);
    case "network":
    case "unavailable": {
      const cause = systemCode(error.cause);
      return new Failure(EXIT.network, site.follow.problem("network") + (cause === null ? "" : ` (${cause})`));
    }
    case "blocked":
    case "quota":
      return new Failure(EXIT.refused, site.follow.problem(error.code));
    case "session-expired":
      return new Failure(EXIT.refused, server.elsewhere);
    default:
      return new Failure(EXIT.refused, server.unexpected(`${error.status} ${error.code}`));
  }
}

/** `signal` : Ctrl+C fait échouer ce qui était en cours, de bien des façons, mais c'est la seule raison à donner. */
export function explain(error: unknown, { signal, texts }: { signal: AbortSignal; texts: Messages }): Failure {
  if (error instanceof Failure) return error;
  if (signal.aborted) return new Failure(EXIT.interrupted, texts.interrupted);
  if (error instanceof ApiError) return serverFailure(error, texts);
  if (error instanceof CryptoError) return new Failure(EXIT.damaged, sentence(texts.site.open.end({ name: "corrupt" })));
  if (isChangedFile(error)) return new Failure(EXIT.file, texts.send.changed);
  const code = systemCode(error);
  if (code !== null) return new Failure(EXIT.file, texts.fileProblem(code));
  return new Failure(EXIT.crashed, texts.crashed(String(error)));
}
