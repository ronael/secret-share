import type { Locale } from "../../../client/i18n/locale";
import type { BoardFormat } from "./format";

/** Les textes d'une partie du tableau, dans chaque langue. Le français sert de référence. */
export type BoardDictionary<M> = Readonly<Record<Locale, (format: BoardFormat) => M>>;
