import { type RefObject, useEffect, useRef, useState } from "react";

/**
 * Ce qui accompagne l'ouverture de la porte. Le bouton qui avait le focus vient de disparaître : le
 * clavier et les lecteurs d'écran reprennent au début du tableau. `openings` compte les ouvertures,
 * pour que la marque salue chacune d'un clin d'œil ; arriver sur un tableau déjà ouvert n'en est pas une.
 */
export function useDoorway(open: boolean): { main: RefObject<HTMLElement | null>; openings: number } {
  const main = useRef<HTMLElement>(null);
  const [openings, setOpenings] = useState(0);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    if (!open) return;
    main.current?.focus({ preventScroll: true });
    setOpenings((count) => count + 1);
  }, [open]);
  return { main, openings };
}
