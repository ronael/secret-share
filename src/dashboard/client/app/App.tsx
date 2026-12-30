import { AnimatePresence, m } from "motion/react";
import { useMemo } from "react";
import { useStore } from "../../../client/core/use-store";
import { AutoHeight } from "../../../client/design-system/AutoHeight";
import { Crossfade } from "../../../client/design-system/Crossfade";
import { ENTER, EXIT } from "../../../client/design-system/motion";
import { Slab } from "../../../client/design-system/Slab";
import { Endings } from "../features/activity/components/Endings";
import { Origins } from "../features/activity/components/Origins";
import { Today } from "../features/activity/components/Today";
import { Usage } from "../features/activity/components/Usage";
import type { ActivityStore } from "../features/activity/store";
import { Door } from "../features/entrance/components/Door";
import { SealedDay } from "../features/entrance/components/SealedDay";
import type { EntranceStore } from "../features/entrance/store";
import { SitePanel } from "../features/health/components/SitePanel";
import type { HealthStore } from "../features/health/store";
import { ReportPanel } from "../features/report/components/ReportPanel";
import type { ReportStore } from "../features/report/store";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { VerdictPanel } from "./components/VerdictPanel";
import { VISITS } from "./places";
import type { BoardStore } from "./store";
import { useDoorway } from "./use-doorway";

export interface BoardStores {
  readonly board: BoardStore;
  readonly activity: ActivityStore;
  readonly health: HealthStore;
  readonly report: ReportStore;
}

export interface AppProps {
  readonly entrance: EntranceStore;
  /** Assemble un tableau vide, qui ne demande encore rien. */
  readonly openBoard: () => BoardStores;
  /** Les chiffres sont inventés, et la page le dit. */
  readonly example?: boolean;
}

/**
 * Une seule page, avec une porte. Fermée, elle montre la journée scellée, là où ses chiffres
 * apparaîtront. Ouverte, elle répond dans l'ordre des questions qu'on se pose : tout va-t-il bien, où
 * en est la journée, comment l'usage évolue, d'où viennent les secrets et comment ils finissent, et
 * enfin ce qu'on peut avoir à faire.
 */
export function App({ entrance, openBoard, example = false }: AppProps) {
  const { step, busy, problem } = useStore(entrance);
  // Un tableau neuf à chaque ouverture : refermer la porte jette l'ancien, avec ses chiffres.
  const view = useMemo(() => (step === "open" ? { step, stores: openBoard() } : { step }), [step, openBoard]);
  const open = view.stores !== undefined;
  const { main, openings } = useDoorway(open);
  return (
    <div className="flex min-h-dvh flex-col">
      <Header store={view.stores?.board ?? null} winks={openings} example={example} />
      <main ref={main} tabIndex={-1} className="gutter mx-auto w-full max-w-[76rem] flex-1 pb-16 outline-none">
        <div className="grid items-start gap-x-14 gap-y-10 pt-6 pb-10 sm:pt-10 sm:pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
          <AutoHeight step={open ? "verdict" : "porte"}>
            <Crossfade id={open ? "verdict" : "porte"}>
              {view.stores === undefined ? <Door step={view.step} busy={busy} problem={problem} store={entrance} /> : <VerdictPanel store={view.stores.board} />}
            </Crossfade>
          </AutoHeight>
          <Slab>
            <AutoHeight step={open ? "ouvert" : "scellé"}>
              <Crossfade id={open ? "ouvert" : "scellé"}>{view.stores === undefined ? <SealedDay opening={busy} /> : <Today store={view.stores.activity} />}</Crossfade>
            </AutoHeight>
          </Slab>
        </div>
        <AnimatePresence initial={false}>
          {view.stores === undefined ? null : (
            <m.div
              key="suite"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0, transition: { ...ENTER, delay: 0.12 } }}
              exit={{ opacity: 0, transition: EXIT }}
              // Quand il ne manque que la carte des pays, ou celle des fins, la dernière serait seule sur sa ligne : elle la prend toute.
              className="grid gap-4 sm:gap-5 lg:grid-cols-2"
            >
              <Usage store={view.stores.activity} />
              <Origins store={view.stores.activity} visits={VISITS} />
              <Endings store={view.stores.activity} />
              <SitePanel store={view.stores.health} />
              <ReportPanel store={view.stores.report} className="lg:nth-4:col-span-2" />
            </m.div>
          )}
        </AnimatePresence>
      </main>
      <Footer session={open ? { leaving: busy, problem, onLeave: () => void entrance.leave() } : null} />
    </div>
  );
}
