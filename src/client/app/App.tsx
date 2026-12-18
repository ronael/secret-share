import type { CreateStore } from "../features/create/store";
import { CreatePage } from "../features/create/components/CreatePage";
import { Footer } from "../features/landing/components/Footer";
import { HomePage } from "../features/landing/components/HomePage";
import type { DemoStore } from "../features/landing/store";
import type { OpenStore } from "../features/open/store";
import { OpenPage } from "../features/open/components/OpenPage";
import { Shell } from "./Shell";

export type Route =
  | { name: "home"; demo: DemoStore; origin: string }
  | { name: "create"; store: CreateStore }
  | { name: "open"; store: OpenStore };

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
      return (
        <Shell>
          <OpenPage store={route.store} />
        </Shell>
      );
    case "home":
      return (
        <Shell footer={<Footer />}>
          <HomePage demo={route.demo} origin={route.origin} />
        </Shell>
      );
  }
}
