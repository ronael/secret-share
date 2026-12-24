import { ApiError } from "./http";

/**
 * Ce qui empêche le service de répondre, quoi qu'on lui demande. « network » met en cause la
 * connexion, et ne se dit que si rien n'est revenu ; « server », le service lui-même.
 */
export type ServiceProblem = "network" | "server" | "throttled" | "blocked" | "quota";

export function serviceProblem(error: unknown): ServiceProblem {
  if (!(error instanceof ApiError)) return "server";
  switch (error.code) {
    case "network":
    case "throttled":
    case "blocked":
    case "quota":
      return error.code;
    default:
      return "server";
  }
}
