import { type PageName, projectConfig } from "../../project/config/index";
import { onThisPage } from "../core/links";
import { Button, ButtonLink } from "../design-system/Button";
import { useLocale, useMessages, useSetLocale } from "../i18n/context";
import { LOCALE_NAMES } from "../i18n/locale";
import { appMessages } from "./messages";

/**
 * Passe le site dans l'autre langue, sur place : un lien ouvert, un texte en
 * cours d'écriture restent là. Le bouton porte le nom de la langue d'arrivée,
 * écrit dans cette langue, comme on la cherche. Sur un très petit écran, son code
 * (« EN ») laisse au nom du service la place de tenir sur une ligne ; un lecteur
 * d'écran, lui, lit toujours le nom entier.
 *
 * Une page publique (`page`) a une adresse par langue : le bouton en est alors le lien, qu'on
 * peut ouvrir à part, et qui marche aussi sans JavaScript.
 */
export function LanguageSwitch({ page }: { page?: PageName | undefined }) {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useMessages(appMessages);
  const { locales, pages } = projectConfig;
  const next = locales[(locales.indexOf(locale) + 1) % locales.length] ?? locale;
  const translate = () => setLocale(next);
  const look = { variant: "ghost", size: "sm", icon: "language", title: t.switchLanguage } as const;
  const name = (
    <>
      <span lang={next} className="max-[23rem]:sr-only">
        {LOCALE_NAMES[next]}
      </span>
      <span aria-hidden="true" className="min-[23rem]:hidden">
        {next.toUpperCase()}
      </span>
    </>
  );
  return page === undefined ? (
    <Button {...look} onClick={translate}>
      {name}
    </Button>
  ) : (
    <ButtonLink href={pages[page][next].path} hrefLang={next} {...onThisPage(translate)} {...look}>
      {name}
    </ButtonLink>
  );
}
