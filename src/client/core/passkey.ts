/** Pourquoi une passkey n'a rien rendu. Chaque page le dit à sa façon. */
export type PasskeyRefusal =
  /** La personne a renoncé ou trop attendu, ou son appareil n'avait aucune passkey à proposer. */
  | "cancelled"
  /** Ce navigateur, ou ce gestionnaire de mots de passe, ne sait pas s'en servir comme il le faut ici. */
  | "unsupported";

export class PasskeyError extends Error {
  constructor(readonly refusal: PasskeyRefusal) {
    super(refusal);
    this.name = "PasskeyError";
  }
}
