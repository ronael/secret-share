/**
 * Point d'entrée du navigateur et seul lieu d'assemblage : il lit l'adresse,
 * construit les adaptateurs, relie les cas d'usage aux stores et monte l'écran.
 */
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { isFollowFragment, LINK_FORMAT, linkFormatOf, parseFollowFragment, parseLinkFragment } from "../crypto";
import { projectConfig, publicPages } from "../project/config/index";
import { isToken, newReaderToken } from "../shared/protocol";
import { App, type Route } from "./app/App";
import { createStore } from "./core/store";
import { HttpSecretUploader } from "./features/create/adapters/http-uploader";
import { createMessages } from "./features/create/messages";
import { createCreateStore } from "./features/create/store";
import { createSecret } from "./features/create/usecases/create-secret";
import { HttpSecretFollower } from "./features/follow/adapters/http-follower";
import { createFollowStore } from "./features/follow/store";
import { createFollowed } from "./features/follow/usecases/follow-secret";
import { landingMessages } from "./features/landing/messages";
import { createDemoStore } from "./features/landing/store";
import { createSealPreview } from "./features/landing/usecases/seal-preview";
import { HttpSecretFetcher } from "./features/open/adapters/http-fetcher";
import { createOpenStore } from "./features/open/store";
import { createUnsealer, peekSecret } from "./features/open/usecases/open-secret";
import { I18nProvider } from "./i18n/context";
import { createFormat } from "./i18n/format";
import { arrivalLocale, isLocale, type Locale, regionalTag } from "./i18n/locale";

/**
 * Ce que l'onglet garde d'un lien en cours d'ouverture, dans son propre état, jusqu'à ce que
 * tout soit arrivé : rechargé, il retrouve le pli fermé, ou reprend l'ouverture commencée
 * avec le même jeton de lecture. `tried` : on a déjà demandé à l'ouvrir.
 */
interface KeptLink {
  link: string;
  reader: string;
  tried: boolean;
}

function keptLink(state: unknown): KeptLink | null {
  if (typeof state !== "object" || state === null) return null;
  const { link, reader, tried } = state as Partial<Record<keyof KeptLink, unknown>>;
  if (typeof link !== "string" || !isToken(reader)) return null;
  return { link, reader, tried: tried === true };
}

// La clé est dans le fragment : on la lit, puis on la retire aussitôt de la barre
// d'adresse. L'onglet la garde dans son état le temps de l'ouverture ; l'historique du
// navigateur, lui, garde le lien visité : aucune page ne peut l'en effacer.
//
// Seuls un rechargement et un retour sur la page reprennent ce lien : Chrome garde aussi
// l'état quand une nouvelle visite aboutit à la même adresse, et celle-là veut l'accueil.
//
// Un lien de suivi, lui, reste dans la barre d'adresse : il ne contient aucune clé, et on veut
// pouvoir recharger la page ou la garder en favori. Si une application l'a récrit avec
// « %23 », on le remet d'aplomb : son jeton ne permet que d'effacer, ce que le serveur peut déjà.
const rewrittenFollow = /^\/%23(s\d{1,3}\..+)$/i.exec(window.location.pathname)?.[1];
if (rewrittenFollow !== undefined) window.history.replaceState(null, "", `/#${rewrittenFollow}`);
const arrived = window.location.hash;
const following = isFollowFragment(arrived);
const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
const resuming = navigation?.type === "reload" || navigation?.type === "back_forward";
const kept = arrived === "" && resuming && window.location.pathname === projectConfig.paths.open ? keptLink(window.history.state) : null;
const fragment = arrived !== "" ? arrived : (kept?.link ?? "");
if ((arrived !== "" && !following) || (kept === null && window.history.state !== null)) {
  window.history.replaceState(null, "", window.location.pathname + window.location.search + (following ? arrived : ""));
}

// Une application qui récrit le « # » en « %23 » met la clé dans le chemin : elle est
// partie au serveur avec l'adresse. On la retire de l'onglet, et on ne l'ouvre pas.
const exposedKey = /^\/%23v\d{1,3}\./i.test(window.location.pathname);
if (exposedKey) window.history.replaceState(null, "", "/");

// Un autre lien collé dans cet onglet ne change que le fragment : le navigateur
// ne recharge pas la page. On la recharge pour le lire et le retirer pareil.
// (Aucun lien interne de ce site n'utilise de fragment.)
window.addEventListener("hashchange", () => window.location.reload());

/** La page publique de cette adresse ; null à une adresse inconnue, ou sur /new. */
const here = publicPages().find(({ path }) => path === window.location.pathname) ?? null;

// La langue : celle de l'adresse si elle en a une à elle, puis celle choisie sur ce site la
// dernière fois, puis la première que préfère le navigateur. Seul un choix explicite est
// retenu, sur cet appareil.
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

const locale = createStore<Locale>(arrivalLocale(here, savedLocale(), preferred));
document.documentElement.lang = locale.get();
locale.subscribe((next) => {
  try {
    localStorage.setItem(LOCALE_KEY, next);
  } catch {
    // Le choix vaudra pour cette page seulement.
  }
});

const formatFor = (language: Locale) => createFormat(language, regionalTag(language, preferred));

/** Le texte de départ de l'essai, dans chaque langue, celle de la page en premier. */
function demoSamples(): string[] {
  const first = locale.get();
  const order = [first, ...projectConfig.locales.filter((other) => other !== first)];
  return order.map((each) => landingMessages[each](formatFor(each)).demo.sample);
}

/** Le destinataire reçoit l'archive sous un nom écrit dans la langue de qui l'envoie. */
function archiveName(count: number): string {
  const language = locale.get();
  return createMessages[language](formatFor(language)).composer.file.archiveName(count);
}

function chooseRoute(): Route {
  const origin = window.location.origin;
  const creator = () => {
    const uploader = new HttpSecretUploader();
    return createCreateStore((content, options) => createSecret(uploader, content, { ...options, origin, archiveName }));
  };
  // Création ouverte : le Worker renvoie /new vers l'accueil, où se trouve le formulaire.
  if (window.location.pathname === projectConfig.paths.create && projectConfig.creation === "private") {
    return { name: "create", store: creator() };
  }
  if (following) {
    const link = parseFollowFragment(fragment);
    const store = createFollowStore(link === null ? null : createFollowed(new HttpSecretFollower(), link));
    void store.check();
    return { name: "follow", store, link: `${origin}/${fragment}` };
  }
  if (exposedKey) return { name: "open", store: createOpenStore({ name: "invalid-link", reason: "exposed" }, false) };
  if (fragment !== "") {
    const link = parseLinkFragment(fragment);
    if (link === null) {
      const reason = (linkFormatOf(fragment) ?? 0) > LINK_FORMAT ? "newer" : "damaged";
      return { name: "open", store: createOpenStore({ name: "invalid-link", reason }, false) };
    }
    const reader = kept?.reader ?? newReaderToken();
    const keep = (tried: boolean) => window.history.replaceState({ link: fragment, reader, tried } satisfies KeptLink, "");
    const forget = () => window.history.replaceState(null, "");
    keep(kept?.tried ?? false);
    const fetcher = new HttpSecretFetcher();
    const unseal = createUnsealer(fetcher, link, { readerToken: reader, onReceived: forget });
    const store = createOpenStore(
      (passphrase) => {
        keep(true);
        return unseal(passphrase);
      },
      link.hasPassphrase,
      { peek: () => peekSecret(fetcher, link), resumed: kept?.tried ?? false },
    );
    // Une fin (déjà ouvert, expiré, refusé) n'a plus rien à reprendre.
    store.subscribe(({ phase }) => {
      if (phase.name === "gone" || phase.name === "corrupt" || phase.name === "invalid-link") forget();
    });
    // Un lien déjà ouvert ou expiré le dit dès l'arrivée, sans attendre un clic.
    void store.check();
    return { name: "open", store };
  }
  // À une adresse inconnue, le Worker sert la page d'accueil, avec le statut 404.
  if (here === null) return { name: "open", store: createOpenStore({ name: "gone", reason: "unknown" }, false) };
  if (here.name !== "home") return { name: "text", page: here.name };
  // Les essais de la page d'accueil chiffrent sur place, avec une clé tirée pour cette visite.
  const seal = createSealPreview(origin);
  const trial = createDemoStore(seal, []);
  if (projectConfig.creation === "public") return { name: "home", origin, trial, start: { kind: "tool", store: creator() } };
  return { name: "home", origin, trial, start: { kind: "demo", demo: createDemoStore(seal, demoSamples()) } };
}

const route = chooseRoute();

// Une page publique a une adresse par langue : elle suit le bouton, et rechargée ou envoyée à
// quelqu'un, la page garde sa langue. Celle d'un secret ou d'un suivi, elle, ne bouge pas. Un
// téléphone partage l'adresse de référence plutôt que celle de la barre : la bonne, ou aucune.
const reference = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
if (here !== null && (route.name === "home" || route.name === "text")) {
  locale.subscribe((next) => {
    const { path } = projectConfig.pages[here.name][next];
    window.history.replaceState(null, "", path);
    if (reference !== null) reference.href = path;
  });
} else {
  reference?.remove();
}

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
