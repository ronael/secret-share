/**
 * Le seul endroit où le service écrit dans ses journaux. Ils vont souvent plus loin qu'on ne croit (un
 * fichier, un outil, une capture d'écran) : ni lien, ni clé, ni identifiant n'y entre.
 */

import { say } from "./language.ts";

/** Ce que doit savoir la personne qui a lancé ce programme. */
export function tell(text: string): void {
  // oxlint-disable-next-line no-console -- où répond le service, ou ce qu'a fait une commande : des textes écrits ici, sans rien d'un secret.
  console.log(text);
}

/**
 * Le nom et le code d'une erreur, sans son message : celui du système de fichiers cite le chemin,
 * donc l'identifiant du secret.
 */
function errorName(error: unknown): string {
  if (!(error instanceof Error)) return say("inconnue", "unknown");
  return "code" in error ? `${error.name} ${String(error.code)}` : error.name;
}

/** Une panne : ce que faisait le service, et le nom de l'erreur. */
export function reportFailure(doing: string, error: unknown): void {
  // oxlint-disable-next-line no-console -- le nom et le code de l'erreur, rien d'autre : sans eux, une panne ne laisserait aucune trace.
  console.error(doing, errorName(error));
}

/** Arrête tout, et dit pourquoi. */
export function refuse(reason: string): never {
  // oxlint-disable-next-line no-console -- pourquoi le service s'arrête : un texte écrit ici, ou le message du système avant toute requête.
  console.error(reason);
  process.exit(1);
}
