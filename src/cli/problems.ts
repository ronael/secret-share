/** Ce qu'on dit d'une erreur, et le code de sortie qui va avec. */
import { ApiError } from "../client/core/http";
import { serviceProblem } from "../client/core/service-problem";
import type { ClosedReason } from "../client/features/answer/usecases/answer-request";
import { FileChangedError } from "../client/features/create/read-file";
import { CryptoError } from "../crypto";
import type { GoneReason, RequestGoneReason } from "../shared/protocol";
import { EXIT, EXIT_FOR_CLOSED, EXIT_FOR_GONE, Failure } from "./exit";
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

/** Il n'y a plus de réponse à attendre. */
export function requestGoneFailure(reason: RequestGoneReason | "unknown", { site }: Messages): Failure {
  return new Failure(EXIT_FOR_CLOSED[reason], sentence(site.ask.end({ name: "gone", reason })));
}

/** On ne peut plus répondre. `lost` : un secret était prêt à partir. */
export function closedFailure(reason: ClosedReason, lost: boolean, { site }: Messages): Failure {
  return new Failure(EXIT_FOR_CLOSED[reason], sentence(site.answer.end({ name: "closed", reason, lost })));
}

/** Le lien est entier, mais le serveur ne le reconnaît pas : `said` le dit comme le site. */
export function unrecognized(said: string): (error: unknown) => never {
  return (error) => {
    throw error instanceof ApiError && error.code === "bad-token" ? new Failure(EXIT.damaged, said) : error;
  };
}

/** Les limites que seule une création rencontre ; `said` les dit selon ce qu'on créait. */
export function creationRefused(said: (limit: "rate-limited" | "daily-limit" | "line-limit") => string): (error: unknown) => never {
  return (error) => {
    const code = error instanceof ApiError ? error.code : null;
    throw code === "rate-limited" || code === "daily-limit" || code === "line-limit" ? new Failure(EXIT.refused, said(code)) : error;
  };
}

function serverFailure(error: ApiError, texts: Messages): Failure {
  const { site, server } = texts;
  switch (error.code) {
    case "gone":
      return goneFailure(error.reason, texts);
    case "network":
    case "unavailable": {
      // Une réponse est arrivée, mais pas du service (adapters/http.ts, askJson) : lui n'a pas répondu.
      if (error.code === "network" && error.status > 0) return new Failure(EXIT.network, server.unexpected(String(error.status)));
      const cause = systemCode(error.cause);
      return new Failure(EXIT.network, site.follow.problem(serviceProblem(error)) + (cause === null ? "" : ` (${cause})`));
    }
    case "throttled":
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
  // Node lit un fichier au fur et à mesure, et refuse la suite s'il a changé depuis.
  if (error instanceof FileChangedError) return new Failure(EXIT.file, texts.send.changed(error.fileName));
  const code = systemCode(error);
  if (code !== null) return new Failure(EXIT.file, texts.fileProblem(code));
  return new Failure(EXIT.crashed, texts.crashed(String(error)));
}
