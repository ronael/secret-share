import { createContext, type ReactNode, useContext, useEffect } from "react";
import type { Store } from "../core/store";
import { useStore } from "../core/use-store";
import type { Dictionary } from "./dictionary";
import { createFormat, type Format } from "./format";
import { type Locale, regionalTag } from "./locale";

interface I18n {
  locale: Store<Locale>;
  /** Les langues du navigateur, dans son ordre : la variante régionale des dates en dépend. */
  preferred: readonly string[];
}

const I18nContext = createContext<I18n | null>(null);

/** Donne la langue à tout l'écran, et la tient à jour dans `<html lang>`. */
export function I18nProvider({ locale, preferred, children }: I18n & { children: ReactNode }) {
  const current = useStore(locale);
  useEffect(() => {
    document.documentElement.lang = current;
  }, [current]);
  return <I18nContext value={{ locale, preferred }}>{children}</I18nContext>;
}

function useI18n(): I18n {
  const i18n = useContext(I18nContext);
  if (i18n === null) throw new Error("I18nProvider manquant");
  return i18n;
}

export function useLocale(): Locale {
  return useStore(useI18n().locale);
}

/** Change la langue de toute la page, sans la recharger : un lien ouvert ou un texte en cours restent là. */
export function useSetLocale(): (locale: Locale) => void {
  const { locale } = useI18n();
  return (next) => locale.set(next);
}

const formats = new Map<string, Format>();

export function useFormat(): Format {
  const { preferred } = useI18n();
  const locale = useLocale();
  const tag = regionalTag(locale, preferred);
  const key = `${locale}|${tag}`;
  let format = formats.get(key);
  if (format === undefined) {
    format = createFormat(locale, tag);
    formats.set(key, format);
  }
  return format;
}

const built = new WeakMap<Dictionary<unknown>, Map<Format, unknown>>();

/** Les textes de `dictionary` dans la langue de la page, construits une fois par langue. */
export function useMessages<M>(dictionary: Dictionary<M>): M {
  const locale = useLocale();
  const format = useFormat();
  let byFormat = built.get(dictionary);
  if (byFormat === undefined) {
    byFormat = new Map();
    built.set(dictionary, byFormat);
  }
  if (!byFormat.has(format)) byFormat.set(format, dictionary[locale](format));
  return byFormat.get(format) as M;
}
