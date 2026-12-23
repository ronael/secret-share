/**
 * Dérivation des clés d'un secret.
 *
 * Tout part de M, 32 octets que le navigateur tire au hasard et n'envoie jamais au
 * serveur (ils voyagent dans le fragment du lien, après le #).
 *
 *   IKM       = M, ou M ‖ PBKDF2(phrase de passe) si une phrase est choisie
 *   jeton     = HKDF-SHA-256(IKM, "secret-share/v1/open-token")     → prouve qu'on détient le lien
 *   clé texte = HKDF-SHA-256(IKM, "secret-share/v1/text-key")       → AES-256-GCM, non extractible
 *   clé fichier = HKDF-SHA-256(IKM, "secret-share/v1/file-key")     → AES-256-GCM, non extractible
 *
 * Le serveur ne reçoit que SHA-256(jeton), puis le jeton au moment d'ouvrir. HKDF
 * étant à sens unique, il ne peut remonter ni à M, ni aux clés. L'adresse du secret
 * ne doit rien à M : le serveur la tire au hasard (`newSecretId`).
 */
import { projectConfig } from "../project/config/index";
import { type Bytes, concatBytes, randomBytes, utf8 } from "./bytes";
import { hkdfAesKey, hkdfBytes } from "./hkdf";
import { type Token, tokenOf } from "./token";

/** Préfixe de toutes les dérivations et données authentifiées de cette version du format. */
export const FORMAT_LABEL = "secret-share/v1";
export const MASTER_BYTES = 32;

/** Le jeton est celui d'ouverture. */
export interface SecretKeys extends Token {
  readonly textKey: CryptoKey;
  readonly fileKey: CryptoKey;
}

export function newMasterSecret(): Bytes {
  return randomBytes(MASTER_BYTES);
}

const labelled = (label: string) => `${FORMAT_LABEL}/${label}`;

/**
 * La phrase de passe telle qu'elle compte : composée en NFC (un « é » tapé sur un
 * clavier ou un autre s'écrit pareil), sans les espaces des deux bouts, qu'un champ
 * masqué ne laisse pas voir et qu'un copier-coller ajoute souvent. Vide, il n'y en a pas.
 */
export function normalizePassphrase(passphrase: string): string {
  return passphrase.normalize("NFC").trim();
}

/** Le nombre de caractères qui comptent, tels qu'on les voit. */
export function passphraseLength(passphrase: string): number {
  return [...normalizePassphrase(passphrase)].length;
}

/**
 * Étire la phrase de passe. Le sel, tiré de la clé d'un lien, est différent d'un lien à
 * l'autre : une même phrase n'y donne jamais la même valeur, et le serveur, qui ignore
 * cette clé, ne peut rien précalculer.
 */
export async function stretchPassphrase(passphrase: string, salt: Bytes): Promise<Bytes> {
  if (normalizePassphrase(passphrase) === "") throw new RangeError("Une phrase de passe vide n'est pas une phrase de passe");
  const key = await crypto.subtle.importKey("raw", utf8(normalizePassphrase(passphrase)), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: projectConfig.crypto.pbkdf2Iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function deriveSecretKeys(master: Bytes, passphrase?: string): Promise<SecretKeys> {
  if (master.length !== MASTER_BYTES) throw new RangeError("Le secret maître doit faire 32 octets");
  const salt = () => hkdfBytes(master, labelled("passphrase-salt"), 16);
  const ikm = passphrase === undefined ? master : concatBytes(master, await stretchPassphrase(passphrase, await salt()));
  return {
    ...(await tokenOf(await hkdfBytes(ikm, labelled("open-token"), 32))),
    textKey: await hkdfAesKey(ikm, labelled("text-key")),
    fileKey: await hkdfAesKey(ikm, labelled("file-key")),
  };
}
