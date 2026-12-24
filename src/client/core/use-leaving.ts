import { useLayoutEffect } from "react";

/** Le petit côté d'un écran de téléphone, en pixels CSS. Une tablette commence bien au-dessus, vers 600. */
const PHONE_SIDE_MAX = 480;

/**
 * Un téléphone, tenu droit ou couché : une seule fenêtre à l'écran, à la différence d'une tablette. On le
 * reconnaît à la taille de l'écran, et non de la page : elle s'élargit quand on la dézoome, et rétrécit sur
 * une tablette que deux applications se partagent.
 */
function isPhone(): boolean {
  const { width, height } = window.screen;
  return window.matchMedia("(pointer: coarse)").matches && Math.min(width, height) <= PHONE_SIDE_MAX;
}

/**
 * Appelle `onLeave` dès que la page n'est plus à l'écran : autre onglet, autre application,
 * écran verrouillé. Une fenêtre passée derrière une autre, mais encore visible, ne compte pas :
 * on peut recopier un secret d'une fenêtre à sa voisine.
 *
 * Sur un téléphone, perdre le focus compte aussi : Safari le retire à la page juste avant
 * de la photographier pour l'aperçu de ses onglets.
 */
export function useLeaving(active: boolean, onLeave: () => void): void {
  useLayoutEffect(() => {
    if (!active) return;
    const phone = isPhone();
    const check = () => {
      if (document.hidden || (phone && !document.hasFocus())) onLeave();
    };
    // La page a pu être quittée, ou la barre d'adresse touchée, avant même que le contenu n'arrive.
    check();
    document.addEventListener("visibilitychange", check);
    if (phone) window.addEventListener("blur", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("blur", onLeave);
    };
  }, [active, onLeave]);
}

/**
 * Un téléphone ou une tablette garde une photo de la page pour son sélecteur d'applications,
 * et la prend avant de prévenir la page qu'on la quitte (mesuré sur iOS 27) : ce qui ne doit
 * pas y figurer doit déjà être caché à ce moment-là.
 */
export function isPhotographedOnLeave(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}
