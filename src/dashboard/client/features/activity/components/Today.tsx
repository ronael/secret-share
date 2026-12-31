import { type ReactNode, useId } from "react";
import { projectConfig } from "../../../../../project/config/index";
import { type DayTotals, secretsAndRequests } from "../../../../../shared/daily-totals";
import { useStore } from "../../../../../client/core/use-store";
import { canRetry } from "../../../core/problem";
import { problemMessages } from "../../../core/problem-messages";
import { Meter } from "../../../design-system/Meter";
import { Placeholder } from "../../../design-system/Placeholder";
import { Unavailable } from "../../../design-system/Unavailable";
import { useFormat, useMessages } from "../../../i18n/context";
import { activityMessages } from "../messages";
import type { ActivityStore, Today as TodayFigures } from "../store";

const { calls, daily } = projectConfig.limits;

/** Les plafonds du jour : ce qui est pris, secrets de test compris, sur ce qui est permis. */
function Budgets({ totals, slowed }: { totals: DayTotals | undefined; slowed: boolean }) {
  const t = useMessages(activityMessages).today;
  const format = useFormat();
  const created = totals === undefined ? null : secretsAndRequests(totals);
  const creations = created === null ? "…" : t.of(format.count(created), format.count(daily.creations));
  const bytes = totals === undefined ? "…" : t.of(format.size(totals.bytes), format.size(daily.bytes));
  const called = totals?.calls;
  return (
    <div className="border-t border-ink-border px-6 py-6 sm:px-8 sm:py-7">
      <h3 className="font-medium">{t.budgets}</h3>
      <Meter label={t.creations} text={creations} share={created === null ? null : created / daily.creations} className="mt-4" />
      <Meter label={t.files} text={bytes} share={totals === undefined ? null : totals.bytes / daily.bytes} className="mt-4" />
      {/* Le service en ligne ne compte peut-être pas encore ses requêtes : on ne dit pas « zéro ». */}
      {totals !== undefined && called === undefined ? null : (
        <Meter
          label={t.calls}
          text={called === undefined ? "…" : t.taken(called)}
          share={called === undefined ? null : called / calls.perDay}
          className="mt-4"
        />
      )}
      {slowed ? <p className="mt-5 text-sm">{t.slowed()}</p> : null}
      <p className="mt-5 text-sm text-ink-muted">{t.reset()}</p>
    </div>
  );
}

/** Les secrets de test de la journée, à part, ou qu'ils sont dans le grand chiffre. Rien quand il n'y en a pas. */
function Tests({ tests }: { tests: TodayFigures["tests"] }) {
  const t = useMessages(activityMessages).today;
  if (tests !== null && secretsAndRequests(tests) === 0) return null;
  return <p className="mt-1 text-ink-muted tabular-nums">{tests === null ? t.mixed : t.tests(tests)}</p>;
}

/** Le grand chiffre est celui des visiteurs : il dit si quelqu'un se sert du site. */
function Figures({ today }: { today: TodayFigures | undefined }) {
  const t = useMessages(activityMessages).today;
  const format = useFormat();
  const creations = today?.visitors.creations;
  const requests = today?.visitors.requests ?? 0;
  return (
    <div className="px-6 pt-5 pb-7 sm:px-8 sm:pt-6 sm:pb-8">
      <p className="text-display">{creations === undefined ? <Placeholder tone="ink" className="w-[2ch]" /> : format.count(creations)}</p>
      <p className="mt-2 text-lead">{t.created(creations ?? 2, today?.tests === null)}</p>
      <p className="mt-1 flex flex-wrap gap-x-4 text-ink-muted tabular-nums">
        {today === undefined ? <Placeholder tone="ink" className="w-[14ch]" /> : <span>{t.opened(today.visitors.endings.opened)}</span>}
        {requests === 0 ? null : <span>{t.requests(requests)}</span>}
        {today === undefined || today.yesterday === null ? null : <span>{t.yesterday(today.yesterday.visitors.creations, today.yesterday.tests === null)}</span>}
      </p>
      {today === undefined ? null : <Tests tests={today.tests} />}
    </div>
  );
}

/**
 * La journée en cours, à poser sur un pli : combien de secrets, et ce qu'il reste avant le plafond, que
 * les demandes et les tests entament aussi. Quand les chiffres ne sont jamais arrivés, c'est elle qui le
 * dit, pour toutes les parties qui les montrent.
 */
export function Today({ store }: { store: ActivityStore }) {
  const id = useId();
  const messages = useMessages(activityMessages);
  const explain = useMessages(problemMessages);
  const format = useFormat();
  const { figures, answer } = useStore(store);
  const today = figures?.today;

  function body(): ReactNode {
    if (today === undefined && answer.problem !== null) {
      const retry = canRetry(answer.problem) ? { label: messages.retry, busy: answer.loading, onRetry: () => void store.history.refresh() } : undefined;
      return <Unavailable tone="ink" message={messages.unavailable} reason={explain(answer.problem)} retry={retry} className="px-6 pt-6 pb-8 sm:px-8" />;
    }
    return (
      <>
        <Figures today={today} />
        <Budgets totals={today?.totals} slowed={today?.slowed ?? false} />
      </>
    );
  }

  return (
    <section aria-labelledby={id} aria-busy={today === undefined && answer.problem === null}>
      <div className="flex items-baseline justify-between gap-4 px-6 pt-5 text-sm text-ink-muted sm:px-8 sm:pt-6">
        <h2 id={id} className="font-medium text-ink-foreground">
          {messages.today.title}
        </h2>
        {today === undefined ? null : <p>{format.day(today.day)}</p>}
      </div>
      {body()}
    </section>
  );
}
