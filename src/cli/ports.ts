/** Ce dont les commandes ont besoin autour d'elles : un serveur, un terminal et des fichiers. */
import type { AnswerDesk } from "../client/features/answer/ports";
import type { RequestKeeper } from "../client/features/ask/ports";
import type { SecretUploader } from "../client/features/create/ports";
import type { SecretFollower } from "../client/features/follow/ports";
import type { SecretFetcher } from "../client/features/open/ports";

/** Les secrets : les envoyer, les ouvrir, les suivre, comme trois écrans du site. */
export type SecretServer = SecretUploader & SecretFetcher & SecretFollower;
/** Les demandes de secret : en créer une, y répondre, comme les deux autres. */
export type RequestServer = RequestKeeper & AnswerDesk;

/** Le serveur d'une instance du service. */
export interface Instance {
  readonly secrets: SecretServer;
  readonly requests: RequestServer;
}

export interface Terminal {
  /** Le résultat s'affiche à l'écran, au lieu de partir dans un tube ou dans un fichier. */
  readonly showsResult: boolean;
  /** Le résultat, seul sur la sortie standard. */
  result(content: string | Blob): Promise<void>;
  /** Ce qu'il faut lire dans tous les cas, sur la sortie d'erreur : une erreur, un avertissement. */
  say(text: string): void;
  /** Ce qui n'aide que quelqu'un devant l'écran : un script n'en garde pas trace. */
  note(text: string): void;
  /** L'avancement, sur une ligne qui se remplace ; null l'efface. Pour l'écran seulement, comme `note`. */
  progress(line: string | null): void;
  /** Ce qu'envoie un tube ou un fichier, `maxBytes` au plus ; null si l'entrée standard est le clavier. */
  input(maxBytes: number): Promise<Uint8Array | null>;
  /** Pose une question ; null si personne n'est là pour répondre. */
  ask(question: string): Promise<string | null>;
  /** La même, sans afficher la réponse. */
  askHidden(question: string): Promise<string | null>;
}

/**
 * Pourquoi on ne pourrait pas écrire quelque part. « foreign » : c'est à un autre compte, qui y lirait le secret.
 * « shared » : d'autres comptes lisent ce fichier, et le système refuse d'en changer les droits.
 */
export type NoRoom = "missing" | "protected" | "foreign" | "shared" | "full";

export interface Files {
  /** Ce qu'il y a à cet endroit ; « other » : un tube, un périphérique. */
  kind(path: string): Promise<"file" | "folder" | "other" | "nothing">;
  /**
   * Un fichier à envoyer, lu sur le disque au fur et à mesure. Échoue tout de suite s'il ne se lit pas ;
   * null s'il ment sur sa taille : il partirait vide, ou coupé.
   */
  read(path: string): Promise<File | null>;
  /** Peut-on écrire `bytes` octets dans ce dossier ou ce tube, ou à la place de ce fichier ? Null si oui. */
  noRoom(path: string, bytes: number): Promise<NoRoom | null>;
  /**
   * Écrit un fichier, que seule la personne peut lire (sous Windows, Node ne sait pas en changer les
   * droits). Faux si la place est prise ; avec `replace`, seulement si elle l'est par un autre compte.
   * Un échec ne laisse pas derrière lui un fichier à moitié écrit.
   */
  save(path: string, content: Blob, replace: boolean): Promise<boolean>;
  /** D'autres comptes peuvent-ils lire ce fichier-ci, une fois écrit ? Oui si son disque ne garde pas les droits. */
  exposed(path: string): Promise<boolean>;
  /** Un dossier tapé à la main : « ~ » y veut dire le sien, que le terminal n'a pas remplacé. */
  typed(path: string): string;
}
