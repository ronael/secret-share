/** Point d'entrée du tableau de bord, et seul lieu où ses adaptateurs sont choisis et reliés. */
import { dashboardConfig, projectConfig } from "../../project/config/index";
import { createBoardStore } from "./app/store";
import { HttpTotals } from "./features/activity/adapters/http-totals";
import { createActivityStore } from "./features/activity/store";
import { GithubRepository } from "./features/health/adapters/github";
import { HttpSiteProbe } from "./features/health/adapters/http-site";
import { createHealthStore } from "./features/health/store";
import { HttpEraser } from "./features/report/adapters/http-eraser";
import { createReportStore } from "./features/report/store";
import { mountBoard } from "./mount";

const activity = createActivityStore(new HttpTotals());
const health = createHealthStore(
  new HttpSiteProbe(),
  new GithubRepository({
    // Sans dépôt public, GitHub répond 404 : le tableau dit alors ce qu'il n'a pas pu vérifier.
    repository: projectConfig.sourceUrl === null ? "" : new URL(projectConfig.sourceUrl).pathname.slice(1),
    checksWorkflow: projectConfig.evidence.dailyCheck,
    testsWorkflow: dashboardConfig.testsWorkflow,
  }),
);
mountBoard({ board: createBoardStore(activity, health), activity, health, report: createReportStore(new HttpEraser()) });
