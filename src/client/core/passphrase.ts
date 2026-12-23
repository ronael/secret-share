/** Choisir une phrase de passe : en tirer une au hasard, ou juger celle qu'on tape. */
import { passphraseLength } from "../../crypto";
import { projectConfig } from "../../project/config/index";
import { randomIndexes } from "../../shared/random-indexes";

/** Sans 0, o, 1, l ni i, et sans majuscule : rien qui se confonde, à lire comme à dicter. */
export const SUGGESTION_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const GROUPS = 3;
const GROUP_LENGTH = 4;

/**
 * Une phrase de passe tirée au hasard, comme « kf7m-2xqd-9hrt » : trois groupes de quatre
 * caractères pris parmi 31, soit près de 60 bits, que le tirage sans biais garde entiers.
 * Les tirets en font partie : ils aident à la lire, et le destinataire les tape aussi.
 */
export function suggestPassphrase(): string {
  const chars = Array.from(randomIndexes(GROUPS * GROUP_LENGTH, SUGGESTION_ALPHABET.length), (index) => SUGGESTION_ALPHABET.charAt(index));
  const groups: string[] = [];
  for (let start = 0; start < chars.length; start += GROUP_LENGTH) groups.push(chars.slice(start, start + GROUP_LENGTH).join(""));
  return groups.join("-");
}

/** Une phrase de passe saisie, mais assez courte pour se deviner : à chaque page de dire si c'est un conseil ou un refus. */
export function isShortPassphrase(passphrase: string): boolean {
  const length = passphraseLength(passphrase);
  return length > 0 && length < projectConfig.crypto.passphraseAdvisedLength;
}
