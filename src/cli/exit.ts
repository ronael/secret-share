/**
 * Comment une commande se termine. Un script s'y fie pour savoir quoi faire ensuite : une fois
 * l'outil publié, un code ne change plus de sens. `--help` et le README du paquet les donnent.
 */
import type { GoneReason, RequestGoneReason } from "../shared/protocol";

export const EXIT = {
  done: 0,
  /** Une panne de l'outil lui-même. */
  crashed: 1,
  /** La commande est mal écrite, ou il lui manque quelque chose. */
  usage: 2,
  /** Le lien a déjà servi : le secret a été ouvert, ou quelqu'un a répondu à la demande. */
  used: 3,
  expired: 4,
  /** Effacé sans avoir été lu : repris par qui l'a envoyé, ou après trop d'essais. Demande annulée, aussi. */
  erased: 5,
  /** Lien ou contenu abîmé, ou lien qui ne mène à rien. */
  damaged: 6,
  /** Phrase de passe fausse, ou que personne n'est là pour donner. */
  passphrase: 7,
  /** Le serveur n'a pas répondu, ou il est en panne. */
  network: 8,
  /** Le serveur a répondu, et refusé. */
  refused: 9,
  /** Un fichier qu'on ne peut ni lire ni écrire. */
  file: 10,
  /** Personne n'a encore répondu à la demande. */
  unanswered: 11,
  /** Ctrl+C : 128 plus le numéro du signal, comme pour tout programme. */
  interrupted: 130,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** Pourquoi il n'y a plus de secret à lire. */
export const EXIT_FOR_GONE: Readonly<Record<GoneReason | "unknown", ExitCode>> = {
  opened: EXIT.used,
  expired: EXIT.expired,
  attempts: EXIT.erased,
  withdrawn: EXIT.erased,
  // Ouvert ici, mais la connexion n'a pas permis de le recevoir à temps.
  unreceived: EXIT.network,
  unknown: EXIT.damaged,
};

/** Pourquoi une demande n'attend plus de réponse. */
export const EXIT_FOR_CLOSED: Readonly<Record<RequestGoneReason | "answered" | "unknown", ExitCode>> = {
  answered: EXIT.used,
  expired: EXIT.expired,
  cancelled: EXIT.erased,
  unknown: EXIT.damaged,
};

/** Un échec prévu : ce qu'on en dit à la personne, et le code qui le dit au script. */
export class Failure extends Error {
  constructor(
    readonly exit: ExitCode,
    message: string,
  ) {
    super(message);
    this.name = "Failure";
  }
}
