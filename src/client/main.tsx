/**
 * Point d'entrée du navigateur et seul lieu d'assemblage : il lit l'adresse,
 * construit les adaptateurs, relie les cas d'usage aux stores et monte l'écran.
 */
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LINK_FORMAT, linkFormatOf, parseLinkFragment } from "../crypto";
import { projectConfig } from "../project/config/index";
import { App, type Route } from "./app/App";
import { createStore } from "./core/store";
import { HttpSecretUploader } from "./features/create/adapters/http-uploader";
import { createCreateStore } from "./features/create/store";
import { createSecret } from "./features/create/usecases/create-secret";
import { landingMessages } from "./features/landing/messages";
import { createDemoStore } from "./features/landing/store";
import { createSealPreview } from "./features/landing/usecases/seal-preview";
import { HttpSecretFetcher } from "./features/open/adapters/http-fetcher";
import { createOpenStore } from "./features/open/store";
import { createUnsealer, peekSecret } from "./features/open/usecases/open-secret";
import { I18nProvider } from "./i18n/context";
import { createFormat } from "./i18n/format";
import { detectLocale, isLocale, type Locale, regionalTag } from "./i18n/locale";

// La clé est dans le fragment : on la lit, puis on la retire aussitôt de la
// barre d'adresse et de l'historique de l'onglet. L'historique du navigateur, lui,
// garde le lien visité : aucune page ne peut l'en effacer.
const fragment = window.location.hash;
if (fragment !== "") window.history.replaceState(null, "", window.location.pathname + window.location.search);

// Une application qui récrit le « # » en « %23 » met la clé dans le chemin : elle est
// partie au serveur avec l'adresse. On la retire de l'onglet, et on ne l'ouvre pas.
const exposedKey = /^\/%23v\d{1,3}\./i.test(window.location.pathname);
if (exposedKey) window.history.replaceState(null, "", "/");

// Un autre lien collé dans cet onglet ne change que le fragment : le navigateur
// ne recharge pas la page. On la recharge pour le lire et le retirer pareil.
// (Aucun lien interne de ce site n'utilise de fragment.)
window.addEventListener("hashchange", () => window.location.reload());

// La langue : celle choisie sur ce site la dernière fois, sinon la première que
// préfère le navigateur. Seul un choix explicite est retenu, sur cet appareil.
const LOCALE_KEY = `${projectConfig.id}.locale`;
const preferred = navigator.languages.length > 0 ? navigator.languages : [navigator.language];

function savedLocale(): Locale | null {
  try {
    const value = localStorage.getItem(LOCALE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null; // Stockage refusé par le navigateur : on s'en passe.
  }
}

const locale = createStore<Locale>(savedLocale() ?? detectLocale(preferred));
document.documentElement.lang = locale.get();
locale.subscribe((next) => {
  try {
    localStorage.setItem(LOCALE_KEY, next);
  } catch {
    // Le choix vaudra pour cette page seulement.
  }
});

/** Le texte de départ de l'essai, dans chaque langue, celle de la page en premier. */
function demoSamples(): string[] {
  const first = locale.get();
  const order = [first, ...projectConfig.locales.filter((other) => other !== first)];
  return order.map((each) => landingMessages[each](createFormat(each, regionalTag(each, preferred))).demo.sample);
}

function chooseRoute(): Route {
  const origin = window.location.origin;
  const creator = () => {
    const uploader = new HttpSecretUploader();
    return createCreateStore((content, options) => createSecret(uploader, content, { ...options, origin }));
  };
  // Création ouverte : le Worker renvoie /new vers l'accueil, où se trouve le formulaire.
  if (window.location.pathname === projectConfig.paths.create && projectConfig.creation === "private") {
    return { name: "create", store: creator() };
  }
  if (exposedKey) return { name: "open", store: createOpenStore({ name: "invalid-link", reason: "exposed" }, false) };
  if (fragment !== "") {
    const link = parseLinkFragment(fragment);
    if (link === null) {
      const reason = (linkFormatOf(fragment) ?? 0) > LINK_FORMAT ? "newer" : "damaged";
      return { name: "open", store: createOpenStore({ name: "invalid-link", reason }, false) };
    }
    const fetcher = new HttpSecretFetcher();
    const store = createOpenStore(createUnsealer(fetcher, link), link.hasPassphrase, () => peekSecret(fetcher, link));
    // Un lien déjà ouvert ou expiré le dit dès l'arrivée, sans attendre un clic.
    void store.check();
    return { name: "open", store };
  }
  // À une adresse inconnue, le Worker sert cette même page, avec le statut 404.
  if (window.location.pathname !== projectConfig.paths.open) {
    return { name: "open", store: createOpenStore({ name: "gone", reason: "unknown" }, false) };
  }
  if (projectConfig.creation === "public") return { name: "home", origin, start: { kind: "tool", store: creator() } };
  // Création réservée : l'essai de la page d'accueil chiffre sur place, avec une clé tirée pour cette visite.
  return { name: "home", origin, start: { kind: "demo", demo: createDemoStore(createSealPreview(origin), demoSamples()) } };
}

const route = chooseRoute();
let root: Root;
let rebuildsLeft = 3;

/**
 * Affiche la page, et la reconstruit si l'affichage plante : une extension du navigateur, par
 * exemple, a pu en déplacer des morceaux, et React s'arrête alors en vidant l'écran. Tout ce
 * qui compte est dans les stores : un secret déjà ouvert, donc effacé du serveur, reste là.
 */
function show(container: HTMLElement): void {
  root = createRoot(container, {
    onUncaughtError(error) {
      reportError(error);
      // Une même panne peut signaler plusieurs erreurs : la première a déjà remplacé la page.
      if (!container.isConnected || rebuildsLeft === 0) return;
      rebuildsLeft -= 1;
      const fresh = document.createElement("div");
      container.replaceWith(fresh);
      show(fresh);
    },
  });
  root.render(
    <StrictMode>
      <I18nProvider locale={locale} preferred={preferred}>
        {/* Mouvements sans glisser-déposer ni animation de mise en page : le script reste léger. */}
        <LazyMotion features={domAnimation} strict>
          <MotionConfig reducedMotion="user">
            <App route={route} />
          </MotionConfig>
        </LazyMotion>
      </I18nProvider>
    </StrictMode>,
  );
}

const container = document.getElementById("app");
if (container === null) throw new Error("Élément #app introuvable");
show(container);

// « Retour » ne doit pas remontrer un secret à la personne suivante. Même servie sans
// cache, Safari garde la page telle qu'on l'a quittée, et la réaffiche le temps de la
// recharger : on la vide en partant.
window.addEventListener("pagehide", () => root.unmount());
window.addEventListener("pageshow", (event) => {
  if (event.persisted) window.location.reload();
});
