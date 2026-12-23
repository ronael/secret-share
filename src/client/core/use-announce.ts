import { useEffect, useRef } from "react";

/**
 * Le premier écran complet ne prend pas le focus ; les suivants, si : un lecteur d'écran annonce
 * alors le nouvel état. `settled` : la page montre autre chose que l'attente du serveur.
 */
export function useAnnounce(settled: boolean): boolean {
  const before = useRef(false);
  const announce = before.current;
  useEffect(() => {
    if (settled) before.current = true;
  }, [settled]);
  return announce;
}
