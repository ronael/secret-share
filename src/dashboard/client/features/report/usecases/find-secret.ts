import { isSecretId } from "../../../../../shared/protocol";

/**
 * L'identifiant dans un lien de secret (`#v1.…`) ou de suivi (`#s1.…`), même coupé, même quand une
 * application a remplacé le `#` par `%23`, et où qu'il soit dans un message collé en entier.
 */
const IN_LINK = /(?:#|%23)[vs]1\.([\w-]{22})(?![\w-])/;

/** Le secret désigné par ce texte : son identifiant seul, jamais la clé. Null si rien n'y ressemble. */
export function findSecret(text: string): string | null {
  const bare = text.trim();
  return isSecretId(bare) ? bare : (IN_LINK.exec(text)?.[1] ?? null);
}
