import type { ReactNode } from "react";
import { projectConfig } from "../../../../../project/config/index";
import { NEW_TAB } from "../../../../../client/core/links";
import { useStore } from "../../../../../client/core/use-store";
import { TEXT_LINK } from "../../../../../client/design-system/text-link";
import { canRetry } from "../../../core/problem";
import { problemMessages } from "../../../core/problem-messages";
import { Card } from "../../../design-system/Card";
import { Placeholder } from "../../../design-system/Placeholder";
import { StatusStrip, type StripCell, type StripState } from "../../../design-system/StatusStrip";
import { Unavailable } from "../../../design-system/Unavailable";
import { useFormat, useMessages } from "../../../i18n/context";
import { healthMessages } from "../messages";
import type { Deployment, Run } from "../ports";
import type { HealthState, HealthStore } from "../store";
import type { CheckedDay } from "../usecases/health-checks";

type Repository = NonNullable<HealthState["repository"]>;

const FACES: Record<CheckedDay["state"], StripState> = { passed: "good", failed: "broken", absent: "missing", before: "none" };
/** Ce que GitHub montre lui-même d'un commit : sept caractères. */
const SHORT_COMMIT = 7;

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 border-t border-border py-3 last:pb-0">
      <dt className="text-muted-foreground">{title}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

function Version({ deployment }: { deployment: Deployment | null }) {
  const t = useMessages(healthMessages).version;
  if (deployment === null) return t.none;
  const short = <span className="font-mono text-[0.9375em]">{deployment.commit.slice(0, SHORT_COMMIT)}</span>;
  return (
    <>
      {projectConfig.sourceUrl === null ? (
        short
      ) : (
        <a href={`${projectConfig.sourceUrl}/commit/${deployment.commit}`} {...NEW_TAB} className={TEXT_LINK}>
          {short}
        </a>
      )}
      <span className="ml-2 text-sm text-muted-foreground">{t.since(deployment.at)}</span>
    </>
  );
}

function Waiting({ deployment }: { deployment: Deployment }) {
  const t = useMessages(healthMessages).waiting;
  if (deployment.waiting === 0) return t.none;
  return (
    <a href={deployment.compareUrl} {...NEW_TAB} className={TEXT_LINK}>
      {t.count(deployment.waiting)}
    </a>
  );
}

function Tests({ tests }: { tests: Run | null }) {
  const t = useMessages(healthMessages).tests;
  if (tests === null) return t.never;
  return (
    <a href={tests.url} {...NEW_TAB} className={TEXT_LINK}>
      {tests.passed ? t.passed : t.failed}
    </a>
  );
}

function Strip({ days }: { days: readonly CheckedDay[] }) {
  const t = useMessages(healthMessages).strip;
  const format = useFormat();
  const cells = days.map(({ day, state }): StripCell => ({ id: day, state: FACES[state], name: format.day(day), text: t.states[state] }));
  const [first] = days;
  return <StatusStrip label={t.label} cells={cells} from={first === undefined ? "" : format.shortDay(first.day)} to={t.to} />;
}

function countDays(days: readonly CheckedDay[]): { passed: number; failed: number; absent: number } {
  const count = (wanted: CheckedDay["state"]) => days.filter(({ state }) => state === wanted).length;
  return { passed: count("passed"), failed: count("failed"), absent: count("absent") };
}

function Details({ repository }: { repository: Repository | null }) {
  const t = useMessages(healthMessages);
  // `undefined` : on ne sait pas encore ; `null` : le site n'a jamais été mis en ligne.
  const deployment = repository?.deployment;
  const waiting = <Placeholder className="w-[9ch]" />;
  return (
    <>
      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-6">
        <h3 className="font-medium">{t.strip.title}</h3>
        <p className="text-sm text-muted-foreground tabular-nums">{repository === null ? waiting : t.strip.summary(countDays(repository.days))}</p>
      </div>
      <div className="mt-3">{repository === null ? <Placeholder shape="block" className="h-14" /> : <Strip days={repository.days} />}</div>
      <p className="mt-3 text-sm text-muted-foreground">{t.strip.explain}</p>
      <dl className="mt-5">
        <Row title={t.version.title}>{deployment === undefined ? waiting : <Version deployment={deployment} />}</Row>
        {deployment === null ? null : <Row title={t.waiting.title}>{deployment === undefined ? waiting : <Waiting deployment={deployment} />}</Row>}
        <Row title={t.tests.title}>{repository === null ? waiting : <Tests tests={repository.tests} />}</Row>
      </dl>
    </>
  );
}

/** Le site en ligne et son code : les contrôles quotidiens, la version servie, ce qui reste à publier. */
export function SitePanel({ store }: { store: HealthStore }) {
  const t = useMessages(healthMessages);
  const explain = useMessages(problemMessages);
  const { answer, repository } = useStore(store);
  return (
    <Card title={t.title}>
      {repository === null && answer.problem !== null ? (
        <Unavailable
          message={t.unavailable}
          reason={explain(answer.problem)}
          retry={canRetry(answer.problem) ? { label: t.retry, busy: answer.loading, onRetry: () => void store.repository.refresh() } : undefined}
          className="mt-4"
        />
      ) : (
        <Details repository={repository} />
      )}
    </Card>
  );
}
