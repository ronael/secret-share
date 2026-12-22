/**
 * Le délai pour recevoir un secret ouvert, partagé par le navigateur, qui l'annonce, et le
 * Worker, qui l'applique.
 */
import { projectConfig } from "../project/config/index";

/**
 * Secondes laissées pour recevoir en entier un secret de `ciphertextBytes` octets chiffrés :
 * `limits.receiveWindowSeconds` au moins, et pour un gros fichier le temps de le télécharger
 * à `limits.receiveBitsPerSecond`. Une coupure en route oblige à tout reprendre : il faut de
 * quoi recommencer. Arrondi à la minute au-dessus, pour que la page l'annonce juste.
 */
export function receiveWindowSeconds(ciphertextBytes: number): number {
  const { receiveWindowSeconds: least, receiveBitsPerSecond } = projectConfig.limits;
  return Math.ceil(Math.max(least, (ciphertextBytes * 8) / receiveBitsPerSecond) / 60) * 60;
}
