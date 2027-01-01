import { isSecretId } from "./protocol";

/** Ce que désigne un lien signalé : un secret, ou la demande de quelqu'un qui en attend un. */
export interface Reported {
  readonly kind: "secret" | "request";
  readonly id: string;
}

/**
 * L'identifiant dans un lien de secret (`#v1.…`), de suivi (`#s1.…`) ou de demande (`#d1.…`,
 * `#r1.…`), même coupé, même quand une application a remplacé le `#` par `%23`, et où qu'il soit
 * dans un message collé en entier.
 */
const IN_LINK = /(?:#|%23)([vsdr])1\.([\w-]{22})(?![\w-])/;

/** Ce que désigne ce texte : un identifiant seul, jamais la clé. Null si rien n'y ressemble. */
export function findReported(text: string): Reported | null {
  const bare = text.trim();
  if (isSecretId(bare)) return { kind: "secret", id: bare };
  const [, letter, id] = IN_LINK.exec(text) ?? [];
  if (id === undefined) return null;
  return { kind: letter === "d" || letter === "r" ? "request" : "secret", id };
}
