/**
 * Suivre un secret qu'on a créé : où en est-il, et l'effacer tant que personne ne l'a ouvert.
 * Le lien de suivi ne contient pas la clé : rien, ici, ne permet de déchiffrer le secret.
 */
import type { FollowLink } from "../../../../crypto";
import { type SecretState, secretState } from "../../../../shared/secret-state";
import type { SecretFollower } from "../ports";

export interface Followed {
  /** Où en est le secret : seul son identifiant part au serveur. */
  check(): Promise<SecretState>;
  /** L'efface, puis dit ce qu'il est devenu : ouvert entre-temps, il est trop tard. */
  withdraw(): Promise<SecretState>;
}

export function createFollowed(server: SecretFollower, { id, token }: FollowLink): Followed {
  return {
    check: async () => secretState(await server.status(id)),
    withdraw: async () => secretState(await server.withdraw(id, token)),
  };
}
