import { useEffect } from "react";
import { projectConfig } from "../../project/config/index";

/**
 * Le titre de l'onglet suit l'écran (« Un secret vous attend · Read Once Secret ») :
 * qui a plusieurs onglets ouverts, ou un lecteur d'écran, sait où il en est.
 * null : le nom seul, comme sur l'accueil.
 */
export function useDocumentTitle(screen: string | null): void {
  useEffect(() => {
    const name = projectConfig.name.display;
    document.title = screen === null ? name : `${screen} · ${name}`;
  }, [screen]);
}
