import { useState } from "react";

/**
 * Combien de fois un message est arrivé. À mettre dans la clé de ce qui l'affiche : quand la même
 * erreur revient avant d'avoir fini de s'effacer, c'est ainsi un nouvel élément de la page. Sans
 * cela, l'ancien reprendrait sa place, et un lecteur d'écran, qui l'a déjà lu, ne dirait rien.
 */
export function useArrivals(present: boolean): number {
  const [last, setLast] = useState({ present, count: present ? 1 : 0 });
  if (last.present !== present) setLast({ present, count: last.count + (present ? 1 : 0) });
  return last.count;
}
