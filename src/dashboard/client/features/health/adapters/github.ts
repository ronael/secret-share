/** Lit l'état du dépôt public dans l'API de GitHub : quatre demandes, sans compte ni jeton. */
import { askGithub } from "../../../core/http";
import type { Deployment, RepositoryReader, RepositoryState, Run } from "../ports";

interface GithubRef {
  readonly ref: string;
}

interface GithubComparison {
  readonly ahead_by: number;
  readonly base_commit: { readonly sha: string };
  readonly html_url: string;
}

interface GithubRun {
  readonly status: string;
  readonly conclusion: string | null;
  /** Ce qui l'a lancé : « schedule », « push », « pull_request »… */
  readonly event: string;
  readonly created_at: string;
  /** Le début du dernier essai, quand une tâche a été relancée. */
  readonly run_started_at?: string;
  readonly html_url: string;
}

const FAILED: ReadonlySet<string> = new Set(["failure", "timed_out", "startup_failure"]);
/**
 * Ce qui lance le contrôle du site en ligne : l'horloge, ou une personne du dépôt. Une pull request joue sa propre
 * version de la tâche, qui ne dit rien du site, et sa branche peut aussi s'appeler « main ».
 */
const CHECK_EVENTS: ReadonlySet<string> = new Set(["schedule", "workflow_dispatch"]);
/** « deploy-20261223-1405 », à l'heure UTC (scripts/deploy.mjs). */
const DEPLOY_TAG = /^refs\/tags\/(deploy-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2}))$/;

/** Les passages terminés, du plus récent au plus ancien ; un passage annulé ou en cours ne dit rien. */
export function finishedRuns(runs: readonly GithubRun[]): Run[] {
  return runs
    .filter(({ conclusion }) => conclusion === "success" || (conclusion !== null && FAILED.has(conclusion)))
    .map((run) => ({ at: Date.parse(run.run_started_at ?? run.created_at), passed: run.conclusion === "success", url: run.html_url }))
    .toSorted((a, b) => b.at - a.at);
}

interface Release {
  readonly tag: string;
  readonly at: number;
}

/**
 * Les mises en ligne, de la plus ancienne à la plus récente, d'après le nom de leur étiquette. Qui peut écrire dans le
 * dépôt peut en poser une datée de l'avenir : elle ferait oublier jusque-là tous les contrôles qui échouent.
 */
export function releases(refs: readonly GithubRef[], now = Date.now()): Release[] {
  return refs
    .flatMap(({ ref }) => {
      const [, tag, year, month, day, hour, minute] = DEPLOY_TAG.exec(ref) ?? [];
      return tag === undefined ? [] : [{ tag, at: Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) }];
    })
    .filter(({ at }) => at <= now)
    .toSorted((a, b) => a.at - b.at);
}

export interface GithubNames {
  /** « propriétaire/nom ». */
  readonly repository: string;
  readonly checksWorkflow: string;
  readonly testsWorkflow: string;
}

export class GithubRepository implements RepositoryReader {
  constructor(private readonly names: GithubNames) {}

  async read(): Promise<RepositoryState> {
    const { checksWorkflow, testsWorkflow } = this.names;
    const [online, checks, tests] = await Promise.all([
      this.online(),
      this.runs(`${checksWorkflow}/runs?branch=main&per_page=60`),
      // Cinq : le dernier passage peut être en cours, ou annulé.
      this.runs(`${testsWorkflow}/runs?branch=main&event=push&per_page=5`),
    ]);
    return { ...online, checks: finishedRuns(checks.filter(({ event }) => CHECK_EVENTS.has(event))), tests: finishedRuns(tests)[0] ?? null };
  }

  private async online(): Promise<Pick<RepositoryState, "deployment" | "onlineSince">> {
    const all = releases(await this.ask<readonly GithubRef[]>("git/matching-refs/tags/deploy-"));
    const latest = all.at(-1);
    if (latest === undefined) return { deployment: null, onlineSince: null };
    return { deployment: await this.deployment(latest), onlineSince: all[0]?.at ?? latest.at };
  }

  private async deployment({ tag, at }: Release): Promise<Deployment> {
    // Une page au-delà des commits : seuls comptent leur nombre et le commit de l'étiquette.
    const comparison = await this.ask<GithubComparison>(`compare/${tag}...main?per_page=1&page=2`);
    return { at, commit: comparison.base_commit.sha, waiting: comparison.ahead_by, compareUrl: comparison.html_url };
  }

  private async runs(query: string): Promise<readonly GithubRun[]> {
    return (await this.ask<{ workflow_runs: readonly GithubRun[] }>(`actions/workflows/${query}`)).workflow_runs;
  }

  private ask<T>(path: string): Promise<T> {
    return askGithub<T>(`/repos/${this.names.repository}/${path}`);
  }
}
