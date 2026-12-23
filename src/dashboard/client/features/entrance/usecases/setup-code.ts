import { isToken } from "../../../../../shared/protocol";
import { SETUP_FRAGMENT } from "../../../../setup-link";

/** Le code d'un lien de création, lu à la fin de l'adresse ; null si elle n'en contient pas. */
export function setupCode(hash: string): string | null {
  const code = hash.startsWith(SETUP_FRAGMENT) ? hash.slice(SETUP_FRAGMENT.length) : "";
  return isToken(code) ? code : null;
}
