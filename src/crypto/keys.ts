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
import { toBase64Url } from "../shared/base64url";
import { type Bytes, concatBytes, randomBytes, utf8 } from "./bytes";

/** Préfixe de toutes les dérivations et données authentifiées de cette version du format. */
export const FORMAT_LABEL = "secret-share/v1";
export const MASTER_BYTES = 32;

export interface SecretKeys {
  /** Jeton d'ouverture, en base64url. Envoyé seulement au moment d'ouvrir. */
  readonly token: string;
  /** SHA-256 du jeton, en base64url : la seule trace que garde le serveur. */
  readonly tokenHash: string;
  readonly textKey: CryptoKey;
  readonly fileKey: CryptoKey;
}

const EMPTY_SALT = new Uint8Array(0);

export function newMasterSecret(): Bytes {
  return randomBytes(MASTER_BYTES);
}

async function importHkdf(ikm: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits", "deriveKey"]);
}

function hkdfParams(label: string) {
  return { name: "HKDF", hash: "SHA-256", salt: EMPTY_SALT, info: utf8(`${FORMAT_LABEL}/${label}`) };
}

async function hkdfBytes(ikm: Bytes, label: string, length: number): Promise<Bytes> {
  const bits = await crypto.subtle.deriveBits(hkdfParams(label), await importHkdf(ikm), length * 8);
  return new Uint8Array(bits);
}

async function hkdfAesKey(ikm: Bytes, label: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    hkdfParams(label),
    await importHkdf(ikm),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * La phrase de passe telle qu'elle compte : composée en NFC (un « é » tapé sur un
 * clavier ou un autre s'écrit pareil), sans les espaces des deux bouts, qu'un champ
 * masqué ne laisse pas voir et qu'un copier-coller ajoute souvent. Vide, il n'y en a pas.
 */
export function normalizePassphrase(passphrase: string): string {
  return passphrase.normalize("NFC").trim();
}

/**
 * Étire la phrase de passe. Le sel dépend de M : un même mot de passe donne des
 * valeurs différentes d'un secret à l'autre, et le serveur, qui ignore M, ne
 * peut rien précalculer.
 */
async function stretchPassphrase(master: Bytes, passphrase: string): Promise<Bytes> {
  const salt = await hkdfBytes(master, "passphrase-salt", 16);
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
  if (passphrase !== undefined && normalizePassphrase(passphrase) === "") {
    throw new RangeError("Une phrase de passe vide n'est pas une phrase de passe");
  }
  const ikm = passphrase === undefined ? master : concatBytes(master, await stretchPassphrase(master, passphrase));
  const token = await hkdfBytes(ikm, "open-token", 32);
  const tokenHash = new Uint8Array(await crypto.subtle.digest("SHA-256", token));
  return {
    token: toBase64Url(token),
    tokenHash: toBase64Url(tokenHash),
    textKey: await hkdfAesKey(ikm, "text-key"),
    fileKey: await hkdfAesKey(ikm, "file-key"),
  };
}
