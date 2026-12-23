/** Ce que l'entrée demande au Worker, et à l'appareil de la personne. */
import type { ChallengeResponse, CreatePasskeyRequest, EnterRequest } from "../../../protocol";

export type Challenge = ChallengeResponse;
export type SignedChallenge = EnterRequest;
export type NewPasskey = Omit<CreatePasskeyRequest, "code">;

/** Pourquoi la porte reste fermée. */
export type Refusal =
  /** La personne a renoncé ou trop attendu, ou son appareil n'avait aucune passkey à proposer. */
  | "cancelled"
  /** Ce navigateur, ou cet appareil, ne sait pas s'en servir. */
  | "unsupported"
  /** Le tableau n'a pas encore de passkey. */
  | "no-passkey"
  /** Cette passkey n'est pas, ou n'est plus, celle du tableau. */
  | "unknown-passkey"
  /** Le lien de création a déjà servi, ou il a expiré. */
  | "link-over"
  /** Le Worker n'accepte pas ce qu'a rendu la passkey, le plus souvent parce qu'elle a trop tardé. */
  | "not-accepted";

export class EntranceError extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal);
    this.name = "EntranceError";
  }
}

export interface Gatekeeper {
  /** Un défi à signer pour entrer ou, avec le code d'un lien, pour créer la passkey. */
  challenge(code?: string): Promise<Challenge>;
  enter(signed: SignedChallenge): Promise<void>;
  create(code: string, created: NewPasskey): Promise<void>;
  leave(): Promise<void>;
}

/** Là où la personne garde ses passkeys : son appareil, ou son gestionnaire de mots de passe. */
export interface PasskeyDevice {
  sign(challenge: Challenge): Promise<SignedChallenge>;
  /** `name` : celui qu'il montrera. */
  create(challenge: Challenge, name: string): Promise<NewPasskey>;
  /** Lui dit que cette passkey n'ouvre rien ici : il cesse de la proposer, s'il sait le faire. */
  forget(rpId: string, id: string): void;
}
