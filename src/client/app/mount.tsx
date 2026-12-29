/** Monter l'application dans la page, et l'en retirer. Rien d'autre ne touche au conteneur. */
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Store } from "../core/store";
import type { ServiceStore } from "../features/service/store";
import { I18nProvider } from "../i18n/context";
import type { Locale } from "../i18n/locale";
import { App, type Route } from "./App";

export interface Mounted {
  routes: Store<Route>;
  service: ServiceStore;
  locale: Store<Locale>;
  /** Les langues que préfère le navigateur. */
  preferred: readonly string[];
}

/** Une page qui replante aussitôt n'est pas reconstruite sans fin. */
const REBUILDS = 3;

/**
 * Affiche la page, et la reconstruit si l'affichage plante : une extension du navigateur, par
 * exemple, a pu en déplacer des morceaux, et React s'arrête alors en vidant l'écran. Tout ce
 * qui compte est dans les stores : un secret déjà ouvert, donc effacé du serveur, reste là.
 */
export function mount(container: HTMLElement, { routes, service, locale, preferred }: Mounted): void {
  let root: Root;
  let rebuildsLeft = REBUILDS;

  function show(place: HTMLElement): void {
    root = createRoot(place, {
      onUncaughtError(error) {
        reportError(error);
        // Une même panne peut signaler plusieurs erreurs : la première a déjà remplacé la page.
        if (!place.isConnected || rebuildsLeft === 0) return;
        rebuildsLeft -= 1;
        const fresh = document.createElement("div");
        place.replaceWith(fresh);
        show(fresh);
      },
    });
    root.render(
      <StrictMode>
        <I18nProvider locale={locale} preferred={preferred}>
          {/* Mouvements sans glisser-déposer ni animation de mise en page : le script reste léger. */}
          <LazyMotion features={domAnimation} strict>
            <MotionConfig reducedMotion="user">
              <App routes={routes} service={service} />
            </MotionConfig>
          </LazyMotion>
        </I18nProvider>
      </StrictMode>,
    );
  }

  show(container);

  // « Retour » ne doit pas remontrer un secret à la personne suivante. Même servie sans
  // cache, Safari garde la page telle qu'on l'a quittée, et la réaffiche le temps de la
  // recharger : on la vide en partant. Sans attendre React, qui plante si une extension en a
  // déplacé des morceaux ; hors de la page, l'écran ne se reconstruit plus.
  window.addEventListener("pagehide", () => {
    document.body.replaceChildren();
    root.unmount();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) window.location.reload();
  });
}
