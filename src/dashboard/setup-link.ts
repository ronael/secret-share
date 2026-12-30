/**
 * Le lien qui crée la passkey du tableau de bord, la première fois ou quand elle est perdue.
 * `pnpm passkey` tire son code au hasard et n'en donne au Worker que l'empreinte, dans le réglage
 * `PASSKEY_SETUP`. Ce fichier n'importe rien : Node le lit tel quel (scripts/passkey.mjs).
 */

/** Après l'adresse du tableau, et avant le code : la fin d'une adresse ne quitte pas le navigateur. */
export const SETUP_FRAGMENT = "#passkey.";

/** Ce que le Worker sait du lien : l'empreinte SHA-256 de son code, et l'instant où il cesse de servir. */
export interface Setup {
  readonly codeHash: string;
  readonly expiresAt: number;
}

/** L'horloge du poste qui tire un lien, celle de GitHub et celle de Cloudflare peuvent différer un peu. */
export const CLOCK_SKEW_MS = 5 * 60_000;

export function writeSetup({ codeHash, expiresAt }: Setup): string {
  return `${codeHash}.${expiresAt}`;
}

/** Une empreinte en base64url (son dernier caractère n'a que seize valeurs possibles), puis des millisecondes. */
const WRITTEN = /^([\w-]{42}[AEIMQUYcgkosw048])\.(\d{13})$/;

/** Null sans réglage, ou s'il est illisible : aucun lien ne crée alors de passkey. */
export function readSetup(written: string | undefined): Setup | null {
  const [, codeHash, expiresAt] = WRITTEN.exec(written ?? "") ?? [];
  return codeHash === undefined ? null : { codeHash, expiresAt: Number(expiresAt) };
}
