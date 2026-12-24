import type { Bytes } from "../../../crypto";
import type { AnswerRequest, AnswerResponse, RequestStatusResponse, UnlockResponse } from "../../../shared/protocol";

/** Ce dont a besoin du serveur qui répond à une demande de secret. */
export interface AnswerDesk {
  /** Dit si la demande attend encore, sans rien changer. */
  status(id: string): Promise<RequestStatusResponse>;
  /** Laisse une réponse. « taken » : quelqu'un d'autre a répondu avant. */
  answer(id: string, request: AnswerRequest): Promise<AnswerResponse | { state: "taken" }>;
  /** Efface un secret déposé pour une demande qui n'en veut plus. */
  withdraw(id: string, followToken: string): Promise<unknown>;
}

/** Ce dont a besoin du serveur qui retrouve sa propre demande avec une phrase de passe. */
export interface SpareUnlocker {
  /** Rend le double de la clé du lien privé contre le jeton tiré de la phrase. « wrong » : ce n'est pas elle. */
  unlock(id: string, token: string): Promise<UnlockResponse | { state: "wrong"; attemptsLeft: number }>;
}

/** Là où la personne qui a fait la demande garde ses passkeys. */
export interface PasskeyReader {
  /** Ce navigateur sait s'en servir. */
  readonly available: boolean;
  /** La valeur de la passkey de ce site que la personne choisit. Échoue en `PasskeyError`. */
  read(): Promise<Bytes>;
}
