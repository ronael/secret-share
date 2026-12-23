/** Point d'entrée du tableau de bord, et seul lieu où ses adaptateurs sont choisis et reliés. */
import { dashboardConfig, projectConfig } from "../../project/config/index";
import { DOOR_ATTRIBUTE, type Door } from "../protocol";
import type { BoardStores } from "./app/App";
import { createBoardStore } from "./app/store";
import { createWorkerClient } from "./core/http";
import { HttpTotals } from "./features/activity/adapters/http-totals";
import { createActivityStore } from "./features/activity/store";
import { BrowserPasskeys } from "./features/entrance/adapters/browser-passkeys";
import { HttpGatekeeper } from "./features/entrance/adapters/http-gatekeeper";
import { createEntranceStore } from "./features/entrance/store";
import { setupCode } from "./features/entrance/usecases/setup-code";
import { GithubRepository } from "./features/health/adapters/github";
import { HttpSiteProbe } from "./features/health/adapters/http-site";
import { createHealthStore } from "./features/health/store";
import { HttpEraser } from "./features/report/adapters/http-eraser";
import { createReportStore } from "./features/report/store";
import { mountApp } from "./mount";

const OPEN: Door = "open";

const entrance = createEntranceStore(new HttpGatekeeper(), new BrowserPasskeys(), {
  open: document.documentElement.getAttribute(DOOR_ATTRIBUTE) === OPEN,
  code: setupCode(window.location.hash),
});

function openBoard(): BoardStores {
  const ask = createWorkerClient(() => entrance.expire());
  const activity = createActivityStore(new HttpTotals(ask));
  const health = createHealthStore(
    new HttpSiteProbe(ask),
    new GithubRepository({
      // Sans dépôt public, GitHub répond 404 : le tableau dit alors ce qu'il n'a pas pu vérifier.
      repository: projectConfig.sourceUrl === null ? "" : new URL(projectConfig.sourceUrl).pathname.slice(1),
      checksWorkflow: projectConfig.evidence.dailyCheck,
      testsWorkflow: dashboardConfig.testsWorkflow,
    }),
  );
  return { board: createBoardStore(activity, health), activity, health, report: createReportStore(new HttpEraser(ask)) };
}

mountApp({ entrance, openBoard });

// Le code d'un lien quitte l'adresse, et l'historique, dès qu'il ne sert plus.
entrance.subscribe(({ step }) => {
  if (step !== "creating" && window.location.hash !== "") window.history.replaceState(null, "", "/");
});
// Un lien ouvert dans cet onglet ne change que la fin de l'adresse : la page repart avec lui.
window.addEventListener("hashchange", () => window.location.reload());
