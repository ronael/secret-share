import { projectConfig } from "../../project/config/index";
import { Button } from "../design-system/Button";
import { useLocale, useMessages, useSetLocale } from "../i18n/context";
import { LOCALE_NAMES } from "../i18n/locale";
import { appMessages } from "./messages";

/**
 * Passe le site dans l'autre langue, sur place : un lien ouvert, un texte en
 * cours d'écriture restent là. Le bouton porte le nom de la langue d'arrivée,
 * écrit dans cette langue, comme on la cherche. Sur un très petit écran, son code
 * (« EN ») laisse au nom du service la place de tenir sur une ligne ; un lecteur
 * d'écran, lui, lit toujours le nom entier.
 */
export function LanguageSwitch() {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useMessages(appMessages);
  const { locales } = projectConfig;
  const next = locales[(locales.indexOf(locale) + 1) % locales.length] ?? locale;
  return (
    <Button variant="ghost" size="sm" icon="language" onClick={() => setLocale(next)} title={t.switchLanguage}>
      <span lang={next} className="max-[23rem]:sr-only">
        {LOCALE_NAMES[next]}
      </span>
      <span aria-hidden="true" className="min-[23rem]:hidden">
        {next.toUpperCase()}
      </span>
    </Button>
  );
}
