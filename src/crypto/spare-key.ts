/**
 * Retrouver sa demande sans avoir gardé de lien privé : avec une passkey, ou une phrase de passe.
 * Chacune ouvre un double de S, la clé du lien privé (request.ts), que le serveur garde chiffré :
 *
 *   double = IV ‖ AES-GCM(clé, S)
 *
 *   avec une passkey            clé = HKDF(K ‖ valeur de la passkey)
 *   avec une phrase de passe    clé = HKDF(K ‖ PBKDF2(phrase, sel tiré de K))
 *
 * On revient par le lien de demande, celui qu'on a envoyé : il porte K, et dit où est la demande.
 *
 * La valeur, 32 octets tirés au hasard à la création de la passkey, est l'identifiant d'utilisateur
 * que son gestionnaire garde avec elle et ne rend qu'une fois la personne d'accord. Tous le font, et
 * tous rendent la même sur tous les appareils : ce n'est pas encore vrai de ce qu'une passkey sait
 * dériver elle-même (extension « prf » de WebAuthn). Mais ce n'est pas un secret pour tous les
 * gestionnaires : certains peuvent la lire sur leurs serveurs. Celui qui a en plus le lien envoyé,
 * parce qu'il est aussi passé par sa messagerie, pourrait ouvrir la réponse (docs/security.md).
 *
 * Le double de la passkey se donne à qui le demande : personne ne devine 32 octets. Une phrase, elle,
 * se devine. Son double ne sort du serveur que contre un jeton tiré d'elle, et cinq jetons faux
 * l'effacent : sans cela, qui a reçu le lien envoyé essaierait chez lui toutes les phrases qu'il
 * veut. Il faut avoir ce lien et une copie du serveur pour le faire, comme pour un secret protégé par
 * une phrase.
 */
import { fromBase64Url, toBase64Url } from "../shared/base64url";
import { SPARE_KEY_BYTES } from "../shared/layout";
import { type Bytes, concatBytes, utf8 } from "./bytes";
import { CryptoError } from "./errors";
import { hkdfAesKey, hkdfBytes } from "./hkdf";
import { stretchPassphrase } from "./keys";
import { openBytes, sealBytes } from "./sealed-bytes";
import { type Token, tokenOf } from "./token";

const label = (name: string) => `secret-share/request/v1/${name}`;

/** La valeur gardée avec une passkey : les mêmes octets pour toutes les demandes. */
export const PASSKEY_VALUE_BYTES = 32;

function passkeyKey(requestKey: Bytes, value: Bytes): Promise<CryptoKey> {
  if (value.length !== PASSKEY_VALUE_BYTES) throw new RangeError("Ce n'est pas ce que rend une passkey de ce site");
  return hkdfAesKey(concatBytes(requestKey, value), label("passkey-key"));
}

export async function sealForPasskey(requestKey: Bytes, value: Bytes, ownerKey: Bytes): Promise<string> {
  return seal(await passkeyKey(requestKey, value), "passkey-spare", ownerKey);
}

/** Échoue si ce double est pour une autre passkey. */
export async function openWithPasskey(requestKey: Bytes, value: Bytes, spareKey: string): Promise<Bytes> {
  return open(await passkeyKey(requestKey, value), "passkey-spare", spareKey);
}

/** Ce qu'on tire d'une phrase de passe : de quoi ouvrir le double, et un jeton qui prouve au serveur qu'on la connaît. */
export interface PassphraseLock extends Token {
  readonly key: CryptoKey;
}

export async function passphraseLock(requestKey: Bytes, passphrase: string): Promise<PassphraseLock> {
  const stretched = await stretchPassphrase(passphrase, await hkdfBytes(requestKey, label("passphrase-salt"), 16));
  const ikm = concatBytes(requestKey, stretched);
  return { key: await hkdfAesKey(ikm, label("passphrase-key")), ...(await tokenOf(await hkdfBytes(ikm, label("passphrase-token"), 32))) };
}

export function sealForPassphrase({ key }: PassphraseLock, ownerKey: Bytes): Promise<string> {
  return seal(key, "passphrase-spare", ownerKey);
}

/** Échoue si ce double n'est pas pour cette phrase. */
export function openWithPassphrase({ key }: PassphraseLock, spareKey: string): Promise<Bytes> {
  return open(key, "passphrase-spare", spareKey);
}

async function seal(key: CryptoKey, name: string, ownerKey: Bytes): Promise<string> {
  return toBase64Url(await sealBytes(key, utf8(label(name)), ownerKey));
}

async function open(key: CryptoKey, name: string, spareKey: string): Promise<Bytes> {
  let sealed: Bytes;
  try {
    sealed = fromBase64Url(spareKey);
  } catch {
    throw new CryptoError("corrupt", "Double mal écrit");
  }
  if (sealed.length !== SPARE_KEY_BYTES) throw new CryptoError("corrupt", "Taille inattendue");
  return openBytes(key, utf8(label(name)), sealed);
}
