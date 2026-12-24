import type { ComponentType } from "react";
import type { PageName } from "../../project/config/index";
import { ComparePage } from "../features/compare/components/ComparePage";
import { LegalPage } from "../features/legal/components/LegalPage";
import { SentPasswordPage } from "../features/guides/components/SentPasswordPage";
import { TrustPage } from "../features/guides/components/TrustPage";

/** Une page publique qui se lit, sans rien à y faire : toutes, sauf l'accueil et la demande d'un secret. */
export type TextPageName = Exclude<PageName, "home" | "request">;

/**
 * Le composant de chacune : le typage refuse une page de `projectConfig.pages` qui n'aurait pas le
 * sien. La construction en tire aussi la page sans JavaScript (PlainPage.tsx) : pas de style en ligne,
 * que la CSP y refuserait, donc pas de Motion ; ni heure du jour ni hasard, qui la changeraient d'une
 * construction à l'autre.
 */
export const TEXT_PAGES: Record<TextPageName, ComponentType> = {
  compare: ComparePage,
  legal: LegalPage,
  sentPassword: SentPasswordPage,
  trust: TrustPage,
};

/** Elle se lit telle que la construction l'écrit : elle n'a pas de script. */
export const isTextPage = (page: PageName): page is TextPageName => page in TEXT_PAGES;
