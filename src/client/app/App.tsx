import { useMemo, useRef } from "react";
import { pageTitle } from "../../project/config/index";
import { useDocumentTitle } from "../core/use-document-title";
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
  | { name: "open"; store: OpenStore }
  | { name: "follow"; store: FollowStore; link: string }
  | { name: "text"; page: TextPageName };

/** Choisit l'écran ; chaque écran reçoit le store que le point d'entrée a préparé pour lui. */
export function App({ route }: { route: Route }) {
  switch (route.name) {
    case "create":
      return (
        <Shell>
          <CreatePage store={route.store} />
        </Shell>
      );
    case "open":
      // Le pied de page dit au destinataire où signaler un lien abusif.
      return (
        <Shell footer={<Footer />}>
          <OpenPage store={route.store} />
        </Shell>
      );
    case "follow":
      return (
        <Shell footer={<Footer />}>
          <FollowPage store={route.store} link={route.link} />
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
  }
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
