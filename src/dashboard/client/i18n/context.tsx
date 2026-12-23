/** Les textes du tableau, dans la langue du navigateur : une page pour une seule personne n'a pas besoin d'un choix. */
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { type Locale, regionalTag } from "../../../client/i18n/locale";
import type { BoardDictionary } from "./dictionary";
import { type BoardFormat, createBoardFormat } from "./format";

interface Language {
  readonly locale: Locale;
  readonly format: BoardFormat;
}

const LanguageContext = createContext<Language | null>(null);

/** `preferred` : les langues du navigateur, dans son ordre, pour la variante régionale des dates. */
export function LanguageProvider({ locale, preferred, children }: { locale: Locale; preferred: readonly string[]; children: ReactNode }) {
  const language = useMemo(() => ({ locale, format: createBoardFormat(locale, regionalTag(locale, preferred)) }), [locale, preferred]);
  return <LanguageContext value={language}>{children}</LanguageContext>;
}

function useLanguage(): Language {
  const language = useContext(LanguageContext);
  if (language === null) throw new Error("LanguageProvider manquant");
  return language;
}

export function useFormat(): BoardFormat {
  return useLanguage().format;
}

export function useMessages<M>(dictionary: BoardDictionary<M>): M {
  const { locale, format } = useLanguage();
  return useMemo(() => dictionary[locale](format), [dictionary, locale, format]);
}
