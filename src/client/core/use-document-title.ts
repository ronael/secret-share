import { useEffect } from "react";
import { projectConfig } from "../../project/config/index";

/**
 * Le titre de l'onglet suit l'écran (« Un secret vous attend · Read Once Secret ») :
 * qui a plusieurs onglets ouverts, ou un lecteur d'écran, sait où il en est.
 * Celui d'une page publique (`pageTitle`) porte déjà le nom, et reste tel quel.
 * null : le nom seul, tant qu'on ne sait rien de plus. undefined : un autre écran s'en charge.
 */
export function useDocumentTitle(screen: string | null | undefined): void {
  useEffect(() => {
    if (screen === undefined) return;
    const name = projectConfig.name.display;
    const title = screen ?? name;
    document.title = title.includes(name) ? title : `${title} · ${name}`;
  }, [screen]);
}
