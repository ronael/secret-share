import { projectConfig } from "../../project/config/index";

/** Une langue du site : voir `projectConfig.locales`. */
export type Locale = (typeof projectConfig.locales)[number];

/** Le nom de chaque langue, écrit dans cette langue : c'est ainsi qu'on la reconnaît. */
export const LOCALE_NAMES: Record<Locale, string> = { fr: "Français", en: "English" };

/** Variante régionale par défaut, pour les dates et les nombres. */
const DEFAULT_TAGS: Record<Locale, string> = { fr: "fr-FR", en: "en-GB" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (projectConfig.locales as readonly string[]).includes(value);
}

function languageOf(tag: string): string {
  return tag.toLowerCase().split("-")[0] ?? "";
}

/** La première langue du site parmi celles que préfère le navigateur, sinon `fallbackLocale`. */
export function detectLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const language = languageOf(tag);
    if (isLocale(language)) return language;
  }
  return projectConfig.fallbackLocale;
}

/**
 * La langue de la page à l'arrivée. Une adresse dans une autre langue que `fallbackLocale` (« /fr »)
 * garde la sienne, quoi qu'on ait choisi avant : qui l'envoie sait ce que l'autre lira. Ailleurs, le
 * dernier choix fait avec le bouton, sinon la langue du navigateur.
 */
export function arrivalLocale(page: { locale: Locale } | null, saved: Locale | null, preferred: readonly string[]): Locale {
  if (page !== null && page.locale !== projectConfig.fallbackLocale) return page.locale;
  return saved ?? detectLocale(preferred);
}

/**
 * La variante du navigateur pour cette langue (en-US, fr-CA…), pour écrire les
 * dates et les heures comme il en a l'habitude ; sinon la variante par défaut.
 */
export function regionalTag(locale: Locale, preferred: readonly string[]): string {
  for (const tag of preferred) {
    if (languageOf(tag) !== locale || !tag.includes("-")) continue;
    try {
      const [canonical] = Intl.getCanonicalLocales(tag);
      if (canonical !== undefined) return canonical;
    } catch {
      // Étiquette mal formée : on passe à la suivante.
    }
  }
  return DEFAULT_TAGS[locale];
}
