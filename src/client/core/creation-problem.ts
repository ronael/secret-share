import { ApiError } from "./http";

/** Pourquoi le serveur n'a pas créé ce qu'on lui demandait, un secret ou une demande de secret. */
export type CreationProblem = "session-expired" | "blocked" | "rate-limited" | "quota" | "daily-limit" | "network" | "server";

export function creationProblem(error: unknown): CreationProblem {
  if (!(error instanceof ApiError)) return "server";
  switch (error.code) {
    case "session-expired":
    case "unauthorized":
      return "session-expired";
    case "blocked":
    case "rate-limited":
    case "quota":
    case "daily-limit":
    case "network":
      return error.code;
    default:
      return "server";
  }
}
