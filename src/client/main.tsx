/**
 * Point d'entrée du navigateur et seul lieu d'assemblage : il lit l'adresse,
 * construit les adaptateurs, relie les cas d'usage aux stores et monte l'écran.
 */
import {
  LINK_FORMAT,
  linkFormatOf,
  type OwnerLink,
  parseFollowFragment,
  parseLinkFragment,
  parseOwnerFragment,
  parseRequestFragment,
} from "../crypto";
import { type PageName, projectConfig, publicPages } from "../project/config/index";
import { hasRoomFor } from "../shared/blob-room";
import { newReaderToken } from "../shared/protocol";
import type { Route } from "./app/App";
import { type KeptLink, type KeptReader, type KeptRequest, readArrival } from "./app/arrival";
import { mount } from "./app/mount";
import { createStore } from "./core/store";
import { HttpAnswerDesk } from "./features/answer/adapters/http-answer-desk";
import { createAnswerStore } from "./features/answer/store";
import { createAnswering } from "./features/answer/usecases/answer-request";
import { createRecovering } from "./features/answer/usecases/recover-request";
import { BrowserPasskeys } from "./features/ask/adapters/browser-passkeys";
import { HttpRequestKeeper } from "./features/ask/adapters/http-request-keeper";
import { askMessages } from "./features/ask/messages";
import { type AskActions, createAskStore, whenAnswered } from "./features/ask/store";
import { createAsking } from "./features/ask/usecases/ask-secret";
import { createReturning } from "./features/ask/usecases/prepare-return";
import { HttpSecretUploader } from "./features/create/adapters/http-uploader";
import { createMessages } from "./features/create/messages";
import { stampPhoto } from "./features/create/photo/redraw";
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
import { HttpServiceDesk } from "./features/service/adapters/http-service-desk";
import { createServiceStore } from "./features/service/store";
import { createFormat } from "./i18n/format";
import { arrivalLocale, isLocale, type Locale, regionalTag } from "./i18n/locale";

const { origin } = window.location;

// Un lien qui ouvre un secret quitte aussitôt la barre d'adresse ; l'onglet le garde dans son propre
// état tant qu'il sert (src/client/app/arrival.ts).
const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
const { arrival, address } = readArrival({
  pathname: window.location.pathname,
  search: window.location.search,
  hash: window.location.hash,
  state: window.history.state,
  resuming: navigation?.type === "reload" || navigation?.type === "back_forward",
});
if (address !== null) window.history.replaceState(null, "", address);

/** Ce que l'onglet retrouvera s'il est rechargé, à cette adresse ; sans `at`, celle où il est. */
const keep = (state: KeptLink | KeptReader | KeptRequest, at?: string) => window.history.replaceState(state, "", at);
const forget = () => window.history.replaceState(null, "");

/**
 * On est venu par le lien d'une demande. Si c'est la sienne, qu'une passkey ou une phrase de passe a fait
 * retrouver, l'onglet n'ajoute à ce lien que le jeton de lecture, le temps que la réponse arrive : on est
 * peut-être chez quelqu'un d'autre, où un onglet fermé se rouvre, et où « Retour » y ramène.
 */
const bySentLink = arrival.kind === "answer";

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

/** Les passkeys qui rouvrent une demande. Le gestionnaire de mots de passe en montre une neuve sous un nom qui dit à quoi elle sert. */
const passkeys = new BrowserPasskeys(() => {
  const language = locale.get();
  const format = formatFor(language);
  return askMessages[language](format).ways.passkey.name(format.fullDate(Date.now()));
});

/** Le voyant de l'accueil et du pied de page. Il ne demande rien tant qu'il n'est pas à l'écran. */
const service = createServiceStore(new HttpServiceDesk());

// --- Les écrans d'un lien ----------------------------------------------------

/** Un secret à ouvrir. `state` : ce que l'onglet en savait déjà, s'il est rechargé. */
function openSecret(fragment: string, state: Omit<KeptLink, "link">): Route {
  const { reader, tried, asked, alone } = state;
  const link = parseLinkFragment(fragment);
  if (link === null) {
    const reason = (linkFormatOf(fragment) ?? 0) > LINK_FORMAT ? "newer" : "damaged";
    return { name: "open", store: createOpenStore({ name: "invalid-link", reason }, false), asked, alone: false };
  }
  const kept: KeptLink = { ...state, link: fragment };
  if (!bySentLink) keep(kept, projectConfig.paths.open);
  const fetcher = new HttpSecretFetcher();
  const unseal = createUnsealer(fetcher, link, { readerToken: reader, onReceived: forget });
  const store = createOpenStore(
    (passphrase) => {
      if (bySentLink) keep({ reader });
      else keep({ ...kept, tried: true }, projectConfig.paths.open);
      return unseal(passphrase);
    },
    link.hasPassphrase,
    {
      peek: () => peekSecret(fetcher, link),
      resumed: tried,
      // Seuls Chrome et les navigateurs bâtis sur lui limitent cette place à une part de la mémoire de l'appareil ; ce
      // sont aussi les seuls à dire quelle mémoire il a. Ailleurs, l'essai en occuperait pour rien.
      hasRoom: "deviceMemory" in navigator ? hasRoomFor : null,
    },
  );
  // Une fin (déjà ouvert, expiré, refusé) n'a plus rien à reprendre.
  store.subscribe(({ phase }) => {
    if (phase.name === "gone" || phase.name === "corrupt" || phase.name === "invalid-link") forget();
  });
  // Un lien déjà ouvert ou expiré le dit dès l'arrivée, sans attendre un clic.
  void store.check();
  return { name: "open", store, asked, alone };
}

/** Où en est un secret envoyé. `sent` : on vient de l'envoyer, sur cette page, en réponse à une demande. */
function followSecret(fragment: string, sent: boolean): Route {
  const link = parseFollowFragment(fragment);
  const store = createFollowStore(link === null ? null : createFollowed(new HttpSecretFollower(), link));
  void store.check();
  return { name: "follow", store, link: `${origin}/${fragment}`, sent };
}

type AskRoute = Extract<Route, { name: "ask" }>;

/** `link` : la demande dont on a le lien privé ; null quand elle reste à créer. */
function askActions(link: OwnerLink | null): AskActions {
  const keeper = new HttpRequestKeeper();
  return { asking: createAsking(keeper, origin, link), returning: createReturning(keeper, passkeys) };
}

/** Demander un secret. `returning` : le lien privé d'une demande déjà faite. */
function askSecret(returning: { fragment: string; copied: boolean; byPrivateLink: boolean } | null): AskRoute {
  const link = returning === null ? null : parseOwnerFragment(returning.fragment);
  const actions = askActions(link);
  if (returning === null) return waitForAnswer(remembered(createAskStore(actions, "start")));
  if (link === null) return { name: "ask", store: createAskStore(actions, "damaged") };
  const { fragment: request, copied, byPrivateLink } = returning;
  keep({ request, copied, byPrivateLink });
  const store = remembered(createAskStore(actions, byPrivateLink ? "link" : "return", copied));
  void store.check();
  return waitForAnswer(store);
}

/** Tant qu'on attend, l'onglet se souvient de la demande : rechargé, il la retrouve. */
function remembered(store: AskRoute["store"]): AskRoute["store"] {
  store.subscribe(({ phase, copied, byPrivateLink }) => {
    if (phase.name === "waiting") keep({ request: new URL(phase.info.privateLink).hash, copied, byPrivateLink });
    if (phase.name === "gone" || phase.name === "unreadable") forget();
  });
  return store;
}

/** Une fois arrivée, la réponse s'ouvre à la même place, comme tout autre secret ; déjà commencée, l'ouverture reprend avec le même jeton. */
function waitForAnswer(store: AskRoute["store"]): AskRoute {
  const reader = bySentLink ? arrival.reader : null;
  whenAnswered(store, ({ secret, alone }) => routes.set(openSecret(`#${secret}`, { reader: reader ?? newReaderToken(), tried: reader !== null, asked: true, alone })));
  return { name: "ask", store };
}

/** On a retrouvé sa demande : la page qui attend la réponse prend la suite, dès que le serveur lui a dit où elle en est. */
function recognize(link: OwnerLink): void {
  // Une passkey ou une phrase de passe a rendu la clé : on n'a toujours pas copié son lien privé.
  const store = createAskStore(askActions(link), "return");
  const route = waitForAnswer(store);
  const stop = store.subscribe(({ phase }) => {
    if (phase.name === "checking") return;
    stop();
    // La réponse est déjà là : `waitForAnswer` vient de l'ouvrir à la place.
    if (phase.name !== "answered") routes.set(route);
  });
  void store.check();
}

/** Répondre à une demande : y déposer un secret comme un autre, que la page confie à qui l'attend ; puis suivre ce secret. */
function answerRequest(fragment: string): Route {
  const link = parseRequestFragment(fragment);
  const desk = new HttpAnswerDesk();
  const store = createAnswerStore(link === null ? null : { answering: createAnswering(desk, link), recovering: createRecovering(desk, passkeys, link) });
  const stop = store.subscribe(({ phase }) => {
    if (phase.name !== "recognized" || link === null) return;
    // Une seule fois : une vérification plus lente que la passkey changerait encore cet état, et la réponse déjà
    // lue laisserait place à « déjà ouvert ».
    stop();
    recognize({ id: link.id, ownerKey: phase.ownerKey });
  });
  // La personne ne règle rien : son secret attend aussi longtemps que la demande a attendu.
  const secret = newSecret({ ttlSeconds: projectConfig.limits.requestSeconds, passphrase: null });
  secret.subscribe(({ phase }) => {
    if (phase.name === "done") void store.deliver(phase.result);
  });
  void store.check();
  const onSent = () => {
    const { phase } = secret.get();
    if (phase.name !== "done") return;
    const follow = new URL(phase.result.followLink).hash;
    window.history.replaceState(null, "", projectConfig.paths.open + follow);
    routes.set(followSecret(follow, true));
  };
  return { name: "answer", store, secret, onSent };
}

/** Un secret à écrire. `imposed` : ce que la personne n'a pas à choisir. */
function newSecret(imposed: { ttlSeconds?: number; passphrase?: null } = {}) {
  const uploader = new HttpSecretUploader();
  const store = createCreateStore((content, options) => createSecret(uploader, content, { ...options, ...imposed, origin, archiveName }), stampPhoto);
  store.subscribe(({ phase }, before) => {
    // Le voyant ne reste pas vert à côté d'une erreur : il redemande.
    if (before.phase.name === "working" && phase.name === "editing" && phase.problem !== null) void service.doubt();
  });
  return store;
}

// --- Les pages ---------------------------------------------------------------

function pageRoute(): Route {
  const { creation, paths } = projectConfig;
  // Création ouverte : le Worker renvoie /new vers l'accueil, où se trouve le formulaire.
  if (window.location.pathname === paths.create && creation === "private") return { name: "create", store: newSecret() };
  // À une adresse inconnue, Cloudflare sert une copie de l'accueil, avec le statut 404.
  if (here === null) return { name: "open", store: createOpenStore({ name: "gone", reason: "unknown" }, false), asked: false, alone: false };
  if (here.name === "request") return askSecret(null);
  // Les essais de la page d'accueil chiffrent sur place, avec une clé tirée pour cette visite.
  const seal = createSealPreview(origin);
  const trial = createDemoStore(seal, []);
  if (creation === "public") return { name: "home", origin, trial, start: { kind: "tool", store: newSecret() } };
  return { name: "home", origin, trial, start: { kind: "demo", demo: createDemoStore(seal, demoSamples()) } };
}

function firstRoute(): Route {
  switch (arrival.kind) {
    case "secret":
      return openSecret(arrival.fragment, arrival.kept ?? { reader: newReaderToken(), tried: false, asked: false, alone: false });
    case "follow":
      return followSecret(arrival.fragment, false);
    case "answer":
      return answerRequest(arrival.fragment);
    case "request":
      return askSecret(arrival);
    case "exposed":
      // La clé est partie au serveur avec l'adresse : on ne s'en sert plus.
      return arrival.link === "request"
        ? { name: "ask", store: createAskStore(askActions(null), "exposed") }
        : { name: "open", store: createOpenStore({ name: "invalid-link", reason: "exposed" }, false), asked: false, alone: false };
    case "page":
      return pageRoute();
  }
}

const routes = createStore<Route>(firstRoute());

// --- L'adresse de la page ----------------------------------------------------

/** La page publique à l'écran ; aucune quand c'est un secret, un suivi, une réponse, ou sa demande retrouvée par le lien envoyé. */
function pageOf(route: Route): PageName | null {
  if (route.name === "home") return "home";
  return route.name === "ask" && !bySentLink ? "request" : null;
}

// Une page publique a une adresse par langue : elle suit le bouton, et rechargée ou envoyée à
// quelqu'un, la page garde sa langue. Celle d'un secret ou d'un suivi, elle, ne bouge pas. Un
// téléphone partage l'adresse de référence plutôt que celle de la barre : la bonne, ou aucune.
const reference = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');

function moveTo(page: PageName | null): void {
  if (page === null) {
    reference?.remove();
    return;
  }
  const { path } = projectConfig.pages[page][locale.get()];
  window.history.replaceState(window.history.state, "", path);
  if (reference !== null) reference.href = path;
}

const firstPage = pageOf(routes.get());
// Un lien privé ouvre l'adresse de l'accueil : sa page a la sienne.
if (firstPage === null || firstPage !== here?.name) moveTo(firstPage);
locale.subscribe(() => {
  const page = pageOf(routes.get());
  if (page !== null) moveTo(page);
});
routes.subscribe((route) => moveTo(pageOf(route)));

const container = document.getElementById("app");
if (container === null) throw new Error("Élément #app introuvable");
mount(container, { routes, service, locale, preferred });
