import { useCallback, useMemo, useRef, useState } from "react";
import { pageTitle } from "../../project/config/index";
import type { Store } from "../core/store";
import { useDocumentTitle } from "../core/use-document-title";
import { useStore } from "../core/use-store";
import { InTurn } from "../design-system/InTurn";
import { AnswerPage } from "../features/answer/components/AnswerPage";
import type { AnswerStore } from "../features/answer/store";
import { AskPage } from "../features/ask/components/AskPage";
import type { AskStore } from "../features/ask/store";
import { CreatePage } from "../features/create/components/CreatePage";
import { CreatePanel, type CreatePanelHandle } from "../features/create/components/CreatePanel";
import type { CreateStore } from "../features/create/store";
import { FollowPage } from "../features/follow/components/FollowPage";
import type { FollowStore } from "../features/follow/store";
import { Footer } from "../features/landing/components/Footer";
import { HomePage } from "../features/landing/components/HomePage";
import type { Pulse } from "../features/landing/pulse";
import type { DemoStore } from "../features/landing/store";
import type { OpenStore } from "../features/open/store";
import { OpenPage } from "../features/open/components/OpenPage";
import { useLocale } from "../i18n/context";
import { Shell } from "./Shell";
import { TEXT_PAGES, type TextPageName } from "./text-pages";

export type Route =
  | { name: "home"; origin: string; trial: DemoStore; start: { kind: "tool"; store: CreateStore } | { kind: "demo"; demo: DemoStore } }
  | { name: "create"; store: CreateStore }
  | { name: "text"; page: TextPageName }
  | LinkRoute;

/** Les écrans d'un lien. Certains passent la main à un autre, sans que la page se recharge. */
type LinkRoute =
  /** `asked`, `alone` : voir OpenPage. */
  | { name: "open"; store: OpenStore; asked: boolean; alone: boolean }
  | { name: "follow"; store: FollowStore; link: string; sent: boolean }
  /** Une fois la réponse arrivée, « open » prend la suite. */
  | { name: "ask"; store: AskStore }
  /** Une fois la réponse partie, « follow » prend la suite ; « ask », si c'est sa propre demande. `secret` : ce qu'on y dépose. */
  | { name: "answer"; store: AnswerStore; secret: CreateStore; onSent: () => void };

/** Choisit l'écran ; chaque écran reçoit le store que le point d'entrée a préparé pour lui. */
export function App({ routes }: { routes: Store<Route> }) {
  const route = useStore(routes);
  switch (route.name) {
    case "create":
      return (
        <Shell>
          <CreatePage store={route.store} />
        </Shell>
      );
    case "text":
      return <TextPage page={route.page} />;
    case "home":
      return route.start.kind === "tool" ? (
        <ToolHome store={route.start.store} trial={route.trial} origin={route.origin} />
      ) : (
        <DemoHome demo={route.start.demo} trial={route.trial} origin={route.origin} />
      );
    default:
      return <LinkPage route={route} />;
  }
}

/** Le cadre reste en place quand un écran prend la suite d'un autre. Son pied dit où signaler un lien abusif. */
function LinkPage({ route }: { route: LinkRoute }) {
  const [first] = useState(route);
  return (
    <Shell page={route.name === "ask" ? "request" : undefined} footer={<Footer />}>
      <InTurn id={route.name} className="flex flex-1 flex-col">
        <LinkScreen route={route} follows={route !== first} />
      </InTurn>
    </Shell>
  );
}

function LinkScreen({ route, follows }: { route: LinkRoute; follows: boolean }) {
  switch (route.name) {
    case "open":
      return <OpenPage store={route.store} asked={route.asked} alone={route.alone} follows={follows} />;
    case "follow":
      return <FollowPage store={route.store} link={route.link} sent={route.sent} />;
    case "ask":
      return <AskPage store={route.store} follows={follows} />;
    case "answer":
      return <AnswerScreen route={route} />;
  }
}

function AnswerScreen({ route }: { route: Extract<LinkRoute, { name: "answer" }> }) {
  const [sealed, setSealed] = useState(false);
  const onSealed = useCallback(() => setSealed(true), []);
  return (
    <AnswerPage
      store={route.store}
      composer={<CreatePanel store={route.secret} variant="answer" onSealed={onSealed} />}
      sealed={sealed}
      onSent={route.onSent}
    />
  );
}

/** Les mentions légales, et toute page qui se lit : son titre est celui que les moteurs affichent. */
function TextPage({ page }: { page: TextPageName }) {
  useDocumentTitle(pageTitle(page, useLocale()));
  const Content = TEXT_PAGES[page];
  return (
    <Shell page={page} footer={<Footer />}>
      <Content />
    </Shell>
  );
}

/** Création réservée : un essai qui ne transmet rien tient la place du formulaire. */
function DemoHome({ demo, trial, origin }: { demo: DemoStore; trial: DemoStore; origin: string }) {
  useDocumentTitle(pageTitle("home", useLocale()));
  return (
    <Shell page="home" footer={<Footer />}>
      <HomePage start={{ kind: "demo", demo }} trial={trial} origin={origin} />
    </Shell>
  );
}

/** Création ouverte : le formulaire est en haut de l'accueil, et le bas de page sait y ramener. */
function ToolHome({ store, trial, origin }: { store: CreateStore; trial: DemoStore; origin: string }) {
  const panel = useRef<CreatePanelHandle>(null);
  // Le fond du haut de page s'agite quand un secret se scelle, pas pendant qu'on l'écrit.
  const pulse = useMemo<Pulse>(
    () => ({
      subscribe: (listener) =>
        store.subscribe((state, previous) => {
          if (state.phase.name === "working" && previous.phase.name !== "working") listener();
        }),
    }),
    [store],
  );
  const create = () => panel.current?.focus();
  return (
    <Shell page="home" footer={<Footer onCreate={create} />}>
      <HomePage
        start={{ kind: "tool", tool: <CreatePanel ref={panel} store={store} variant="embedded" />, pulse, onCreate: create }}
        trial={trial}
        origin={origin}
      />
    </Shell>
  );
}
