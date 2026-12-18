/**
 * Point d'entrée du navigateur et seul lieu d'assemblage : il lit l'adresse,
 * construit les adaptateurs, relie les cas d'usage aux stores et monte l'écran.
 */
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { parseLinkFragment } from "../crypto";
import { projectConfig } from "../project/config/index";
import { App, type Route } from "./app/App";
import { HttpSecretUploader } from "./features/create/adapters/http-uploader";
import { createCreateStore } from "./features/create/store";
import { createSecret } from "./features/create/usecases/create-secret";
import { createDemoStore } from "./features/landing/store";
import { createSealPreview } from "./features/landing/usecases/seal-preview";
import { HttpSecretFetcher } from "./features/open/adapters/http-fetcher";
import { createOpenStore } from "./features/open/store";
import { peekSecret, unsealSecret } from "./features/open/usecases/open-secret";

// La clé est dans le fragment : on la lit, puis on la retire aussitôt de la
// barre d'adresse et de l'historique de l'onglet.
const fragment = window.location.hash;
if (fragment !== "") window.history.replaceState(null, "", window.location.pathname + window.location.search);

// Un autre lien collé dans cet onglet ne change que le fragment : le navigateur
// ne recharge pas la page. On la recharge pour le lire et le retirer pareil.
// (Aucun lien interne de ce site n'utilise de fragment.)
window.addEventListener("hashchange", () => window.location.reload());

function chooseRoute(): Route {
  const origin = window.location.origin;
  if (window.location.pathname === projectConfig.paths.create) {
    const uploader = new HttpSecretUploader();
    return { name: "create", store: createCreateStore((content, options) => createSecret(uploader, content, { ...options, origin })) };
  }
  if (fragment !== "") {
    const link = parseLinkFragment(fragment);
    if (link === null) return { name: "open", store: createOpenStore(null, false) };
    const fetcher = new HttpSecretFetcher();
    const store = createOpenStore(
      (passphrase) => unsealSecret(fetcher, link, passphrase),
      link.hasPassphrase,
      () => peekSecret(fetcher, link),
    );
    // Un lien déjà ouvert ou expiré le dit dès l'arrivée, sans attendre un clic.
    void store.check();
    return { name: "open", store };
  }
  // L'essai de la page d'accueil chiffre sur place, avec une clé tirée pour cette visite.
  return { name: "home", demo: createDemoStore(createSealPreview(origin)), origin };
}

const container = document.getElementById("app");
if (container === null) throw new Error("Élément #app introuvable");
createRoot(container).render(
  <StrictMode>
    {/* Mouvements sans glisser-déposer ni animation de mise en page : le script reste léger. */}
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <App route={chooseRoute()} />
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
);
