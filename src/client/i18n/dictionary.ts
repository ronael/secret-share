import type { Format } from "./format";
import type { Locale } from "./locale";

/**
 * Les textes d'une partie du site, dans chaque langue. Chaque langue est une
 * fonction des mises en forme, pour écrire tailles, dates et durées dans le texte.
 */
export type Dictionary<M> = Readonly<Record<Locale, (format: Format) => M>>;
