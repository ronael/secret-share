/**
 * Les pages publiques en HTML, sans script. La construction exécute ce fichier (scripts/build.mjs) ;
 * il n'est jamais envoyé au navigateur.
 */
// La version « edge » : celle du navigateur ouvre un canal qui empêcherait la construction de finir.
import { renderToStaticMarkup } from "react-dom/server.edge";
import type { PageName } from "../project/config/index";
import { PlainPage } from "./app/PlainPage";
import { createStore } from "./core/store";
import { I18nProvider } from "./i18n/context";
import type { Locale } from "./i18n/locale";

export { isTextPage } from "./app/text-pages";

/** Deux éléments qui se touchent, comme les liens du bas de page : sans mise en page, leurs mots se colleraient. */
const TOUCHING = /<\/(?:a|span)>(?=<(?:a|span)\b)/g;

export function renderPage(page: PageName, locale: Locale): string {
  const html = renderToStaticMarkup(
    <I18nProvider locale={createStore(locale)} preferred={[]}>
      <PlainPage page={page} />
    </I18nProvider>,
  );
  return html.replace(TOUCHING, "$& ");
}
