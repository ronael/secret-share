import { NEW_TAB } from "../../../../../client/core/links";
import { useStore } from "../../../../../client/core/use-store";
import { cn } from "../../../../../client/design-system/cn";
import { TEXT_LINK } from "../../../../../client/design-system/text-link";
import { Card } from "../../../design-system/Card";
import { Placeholder } from "../../../design-system/Placeholder";
import { ShareBar } from "../../../design-system/ShareBar";
import { useFormat, useMessages } from "../../../i18n/context";
import { activityMessages } from "../messages";
import type { ActivityStore } from "../store";
import type { Origins as Counted } from "../usecases/origins";

function Countries({ origins }: { origins: Counted }) {
  const t = useMessages(activityMessages).origins;
  const format = useFormat();
  const { total, first, others } = origins;
  const share = (count: number) => ({ value: format.count(count), detail: format.percent(count / total), share: count / total });
  return (
    <>
      {first.map(({ country, count }) => (
        <ShareBar key={country} label={t.country(country)} {...share(count)} />
      ))}
      {others === null ? null : <ShareBar key="autres" label={t.others(others.countries)} {...share(others.count)} />}
    </>
  );
}

/** Le temps que les chiffres arrivent : quelques lignes, puisqu'on ne sait pas encore combien. */
function Waiting() {
  return ["w-[9ch]", "w-[7ch]", "w-[8ch]"].map((width) => (
    <ShareBar key={width} label={<Placeholder className={width} />} value={<Placeholder className="w-[2ch]" />} detail="" share={0} />
  ));
}

export interface OriginsProps {
  readonly store: ActivityStore;
  /** Où voir les visites, dont le service ne sait rien. */
  readonly visits: string;
}

/**
 * De quels pays viennent les secrets et les demandes de la période, du plus fréquent au moins. S'il
 * n'y en a aucun, la carte le dit : c'est ce qu'on veut savoir quand rien ne bouge que ses propres
 * essais. Rien tant que le service ne compte pas les pays, ou quand les chiffres ne sont jamais arrivés.
 */
export function Origins({ store, visits }: OriginsProps) {
  const t = useMessages(activityMessages).origins;
  const { figures, answer, length } = useStore(store);
  const origins = figures?.period.origins;
  if (origins === null || (origins === undefined && answer.problem !== null)) return null;
  const nobody = origins?.total === 0;
  return (
    <Card title={t.title} lead={origins === undefined ? <Placeholder className="w-[24ch]" /> : t.total(origins.total, length, origins.since)}>
      {nobody ? null : <dl className="mt-6 grid gap-5">{origins === undefined ? <Waiting /> : <Countries origins={origins} />}</dl>}
      <p className={cn("text-sm text-muted-foreground", nobody ? "mt-4" : "mt-auto pt-6")}>
        {t.note}{" "}
        <a href={visits} {...NEW_TAB} className={TEXT_LINK}>
          {t.visits}
        </a>
      </p>
    </Card>
  );
}
