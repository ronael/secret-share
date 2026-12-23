import type { ActivityStore } from "../features/activity/store";
import { Endings } from "../features/activity/components/Endings";
import { Today } from "../features/activity/components/Today";
import { Usage } from "../features/activity/components/Usage";
import { SitePanel } from "../features/health/components/SitePanel";
import type { HealthStore } from "../features/health/store";
import { ReportPanel } from "../features/report/components/ReportPanel";
import type { ReportStore } from "../features/report/store";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { VerdictPanel } from "./components/VerdictPanel";
import type { BoardStore } from "./store";
import { useRefreshing } from "./use-refreshing";

export interface BoardStores {
  readonly board: BoardStore;
  readonly activity: ActivityStore;
  readonly health: HealthStore;
  readonly report: ReportStore;
}

/**
 * Le tableau, dans l'ordre des questions qu'on se pose : tout va-t-il bien, où en est la journée,
 * comment l'usage évolue, comment les secrets finissent, et enfin ce qu'on peut avoir à faire.
 * `example` : les chiffres sont inventés, et la page le dit.
 */
export function Board({ stores, example = false }: { stores: BoardStores; example?: boolean }) {
  const { board, activity, health, report } = stores;
  useRefreshing(board);
  return (
    <div className="flex min-h-dvh flex-col">
      <Header store={board} example={example} />
      <main className="gutter mx-auto w-full max-w-[76rem] flex-1 pb-16">
        <div className="grid items-start gap-x-14 gap-y-10 pt-6 pb-10 sm:pt-10 sm:pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
          <VerdictPanel store={board} />
          <Today store={activity} />
        </div>
        {/* Tant qu'aucun secret ne s'est terminé, la deuxième carte manque : la dernière prend alors sa place, à côté du site. */}
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
          <Usage store={activity} />
          <Endings store={activity} />
          <SitePanel store={health} />
          <ReportPanel store={report} className="lg:nth-4:col-span-2" />
        </div>
      </main>
      <Footer />
    </div>
  );
}
