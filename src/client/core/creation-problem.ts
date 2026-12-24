import { ApiError } from "./http";
import { type ServiceProblem, serviceProblem } from "./service-problem";

/** Pourquoi le serveur n'a pas créé ce qu'on lui demandait, un secret ou une demande de secret. */
export type CreationProblem = "session-expired" | "rate-limited" | "daily-limit" | "line-limit" | ServiceProblem;

export function creationProblem(error: unknown): CreationProblem {
  switch (error instanceof ApiError ? error.code : null) {
    case "session-expired":
    case "unauthorized":
      return "session-expired";
    case "rate-limited":
      return "rate-limited";
    case "daily-limit":
      return "daily-limit";
    case "line-limit":
      return "line-limit";
    default:
      return serviceProblem(error);
  }
}
