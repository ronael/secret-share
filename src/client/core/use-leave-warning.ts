import { useEffect } from "react";

/**
 * Tant que `active`, le navigateur demande confirmation avant de quitter ou de recharger la
 * page. Son texte est imposé et l'iPhone l'ignore : c'est le dernier filet, réservé à une
 * perte définitive. Ainsi un fichier reçu mais pas enregistré, une réponse pas encore livrée,
 * ou une demande sans moyen d'y revenir.
 */
export function useLeaveWarning(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Les navigateurs d'avant 2023 attendent aussi une valeur de retour.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}
