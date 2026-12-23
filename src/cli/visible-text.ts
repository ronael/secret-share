/**
 * Ce qui, dans un texte reçu, agirait sur le terminal au lieu de s'y lire : déplacer le curseur,
 * effacer ce qui précède, renverser le sens de lecture.
 */
const ACTING = /\r\n|[\p{Cc}\p{Bidi_Control}]/gu;
const HARMLESS: ReadonlySet<string> = new Set(["\r\n", "\n", "\t"]);

/** Le texte, avec ces caractères écrits en toutes lettres : « \x1b », « \u202e ». */
export function visibleText(text: string): string {
  return text.replace(ACTING, (found) => {
    if (HARMLESS.has(found)) return found;
    const code = found.charCodeAt(0);
    return code < 256 ? `\\x${code.toString(16).padStart(2, "0")}` : `\\u${code.toString(16).padStart(4, "0")}`;
  });
}
