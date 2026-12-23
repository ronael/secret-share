import type { ComponentType } from "react";
import type { PageName } from "../../project/config/index";
import { LegalPage } from "../features/legal/components/LegalPage";

/** Une page publique qui se lit, sans rien à y faire : toutes, sauf l'accueil. */
export type TextPageName = Exclude<PageName, "home">;

/** Le composant de chacune : le typage refuse une page de `projectConfig.pages` qui n'aurait pas le sien. */
export const TEXT_PAGES: Record<TextPageName, ComponentType> = {
  legal: LegalPage,
};
