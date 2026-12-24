import { useEffect, useRef } from "react";

/**
 * Le premier écran complet ne prend pas le focus ; les suivants, si : un lecteur d'écran annonce
 * alors le nouvel état. `settled` : la page n'est plus vide ; elle montre un écran, ou dit que le
 * serveur tarde, et la réponse doit alors s'annoncer. `follows` : cet écran prend la suite d'un
 * autre sans que la page se recharge, donc il s'annonce dès le premier.
 */
export function useAnnounce(settled: boolean, follows = false): boolean {
  const before = useRef(follows);
  const announce = before.current;
  useEffect(() => {
    if (settled) before.current = true;
  }, [settled]);
  return announce;
}
