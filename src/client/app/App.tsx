import { useMemo, useRef } from "react";
import { CreatePage } from "../features/create/components/CreatePage";
import { CreatePanel, type CreatePanelHandle } from "../features/create/components/CreatePanel";
import type { CreateStore } from "../features/create/store";
import { FollowPage } from "../features/follow/components/FollowPage";
import type { FollowStore } from "../features/follow/store";
import { Footer } from "../features/landing/components/Footer";
import { HomePage } from "../features/landing/components/HomePage";
import type { Pulse } from "../features/landing/pulse";
import type { DemoStore } from "../features/landing/store";
import { LegalPage } from "../features/legal/components/LegalPage";
import type { OpenStore } from "../features/open/store";
import { OpenPage } from "../features/open/components/OpenPage";
import { Shell } from "./Shell";

export type Route =
  | { name: "home"; origin: string; trial: DemoStore; start: { kind: "tool"; store: CreateStore } | { kind: "demo"; demo: DemoStore } }
  | { name: "create"; store: CreateStore }
  | { name: "open"; store: OpenStore }
  | { name: "follow"; store: FollowStore; link: string }
  | { name: "legal" };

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
    case "legal":
      return (
        <Shell footer={<Footer />}>
          <LegalPage />
        </Shell>
      );
    case "home":
      return route.start.kind === "tool" ? (
        <ToolHome store={route.start.store} trial={route.trial} origin={route.origin} />
      ) : (
        <Shell footer={<Footer />} greet>
          <HomePage start={{ kind: "demo", demo: route.start.demo }} trial={route.trial} origin={route.origin} />
        </Shell>
      );
  }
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
    <Shell footer={<Footer onCreate={create} />} greet>
      <HomePage
        start={{ kind: "tool", tool: <CreatePanel ref={panel} store={store} variant="embedded" />, pulse, onCreate: create }}
        trial={trial}
        origin={origin}
      />
    </Shell>
  );
}
