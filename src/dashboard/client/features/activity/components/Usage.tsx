import { useStore } from "../../../../../client/core/use-store";
import { cn } from "../../../../../client/design-system/cn";
import { Crossfade } from "../../../../../client/design-system/Crossfade";
import { Segmented } from "../../../../../client/design-system/Segmented";
import { BarChart, type ChartBar } from "../../../design-system/BarChart";
import { Card } from "../../../design-system/Card";
import { Placeholder } from "../../../design-system/Placeholder";
import { useFormat, useMessages } from "../../../i18n/context";
import { type Measure, MEASURES, type PeriodLength, PERIODS } from "../choices";
import { activityMessages } from "../messages";
import type { ActivityStore } from "../store";
import type { Period, PeriodDay } from "../usecases/period";
import { MeasureTiles, written } from "./MeasureTiles";

/** Sur trente jours, une date par semaine suffit, comptée depuis aujourd'hui. */
const DAYS_PER_TICK = 7;

/** Une ligne de la bulle ; en clair, celle que montre le graphique. */
function Detail({ name, text, chosen = false }: { name: string; text: string; chosen?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", !chosen && "text-ink-muted")}>
      <dt>{name}</dt>
      <dd>{text}</dd>
    </div>
  );
}

/** Les trois grandeurs du jour regardé, celle du graphique d'abord à l'œil, puis ses demandes et ses erreurs s'il y en a eu. */
function DayDetails({ day, measure }: { day: PeriodDay | undefined; measure: Measure }) {
  const t = useMessages(activityMessages).usage;
  const format = useFormat();
  if (day === undefined) return null;
  const { values } = day;
  return (
    <>
      <p className="font-medium">{format.day(day.day)}</p>
      {values === null ? (
        <p className="mt-1 text-ink-muted">{t.unknown}</p>
      ) : (
        <dl className="mt-1.5 grid gap-1 tabular-nums">
          {MEASURES.map((each) => (
            <Detail key={each} name={t.short[each]} text={written(format, each, values[each])} chosen={each === measure} />
          ))}
          {day.requests === 0 ? null : <Detail name={t.requests.short} text={format.count(day.requests)} />}
          {day.failed === 0 ? null : <Detail name={t.failures.short} text={t.failures.count(day.failed)} />}
        </dl>
      )}
    </>
  );
}

function UsageChart({ period, measure }: { period: Period; measure: Measure }) {
  const t = useMessages(activityMessages).usage;
  const format = useFormat();
  const last = period.days.length - 1;
  const many = period.days.length > DAYS_PER_TICK;

  function tick(day: string, index: number): string | null {
    if (index === last) return t.today;
    if (!many) return format.weekday(day);
    return (last - index) % DAYS_PER_TICK === 0 ? format.shortDay(day) : null;
  }

  const bars = period.days.map(({ day, values, requests, failed }, index): ChartBar => {
    const value = values === null ? null : values[measure];
    return {
      id: day,
      name: format.day(day),
      tick: tick(day, index),
      value,
      text: value === null ? t.unknown : written(format, measure, value),
      notes: [...(requests === 0 ? [] : [t.requests.said(requests)]), ...(failed === 0 ? [] : [t.failures.said(failed)])],
      current: index === last,
    };
  });
  return (
    <BarChart
      label={t.chart[measure]}
      bars={bars}
      whole={measure !== "bytes"}
      format={(value) => (value === 0 ? "0" : written(format, measure, value))}
      columns={[t.day, t.measures[measure]]}
      renderDetails={(index) => <DayDetails day={period.days[index]} measure={measure} />}
    />
  );
}

/** À quoi se compare l'évolution écrite à côté des trois chiffres. */
function Comparison({ period, length }: { period: Period | undefined; length: PeriodLength }) {
  const t = useMessages(activityMessages).usage;
  if (period === undefined) return <Placeholder className="w-[34ch]" />;
  const compared = MEASURES.some((measure) => period.measures[measure].change !== null);
  return compared ? t.comparison(length, period.countsToday) : t.tooSoon;
}

/** L'usage du service sur sept ou trente jours, une grandeur à la fois. */
export function Usage({ store }: { store: ActivityStore }) {
  const t = useMessages(activityMessages).usage;
  const { figures, answer, length, measure } = useStore(store);
  const period = figures?.period;
  // Aucun chiffre n'est jamais arrivé : la journée en cours le dit déjà.
  if (period === undefined && answer.problem !== null) return null;
  if (period !== undefined && period.measures.creations.sum === null) return <Card title={t.title} lead={t.empty} className="lg:col-span-2" />;

  const choice = (
    <Segmented
      legend={t.period}
      options={PERIODS.map((days) => ({ value: String(days), label: t.days(days) }))}
      value={String(length)}
      onChange={(value) => {
        const chosen = PERIODS.find((days) => String(days) === value);
        if (chosen !== undefined) store.show({ length: chosen });
      }}
    />
  );

  return (
    <Card title={t.title} aside={choice} className="lg:col-span-2">
      <div className="mt-5 grid gap-x-10 gap-y-3 lg:grid-cols-[14.5rem_minmax(0,1fr)]">
        <MeasureTiles period={period} chosen={measure} onChoose={(chosen) => store.show({ measure: chosen })} />
        <Crossfade id={period === undefined ? "attente" : String(length)}>
          {period === undefined ? <Placeholder shape="block" className="mt-7 h-54 sm:h-62" /> : <UsageChart period={period} measure={measure} />}
        </Crossfade>
      </div>
      <div className="mt-6 grid gap-2 text-sm text-muted-foreground">
        {period === undefined || period.failures === null ? null : <p className="text-foreground">{t.failures.period(period.failures.total, period.failures.worst, length)}</p>}
        {period === undefined || period.requests === 0 ? null : <p>{t.requests.period(period.requests, length)}</p>}
        <p>
          <Comparison period={period} length={length} /> {t.robot}
        </p>
      </div>
    </Card>
  );
}
