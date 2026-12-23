import { type Ending, ENDINGS } from "../../../../../shared/daily-totals";
import { useStore } from "../../../../../client/core/use-store";
import { Card } from "../../../design-system/Card";
import { Placeholder } from "../../../design-system/Placeholder";
import { ShareBar } from "../../../design-system/ShareBar";
import { useFormat, useMessages } from "../../../i18n/context";
import { activityMessages } from "../messages";
import type { ActivityStore } from "../store";
import type { Period } from "../usecases/period";

function EndingRow({ ending, period }: { ending: Ending; period: Period | undefined }) {
  const t = useMessages(activityMessages).endings;
  const format = useFormat();
  if (period === undefined) return <ShareBar label={t.names[ending]} value={<Placeholder className="w-[2ch]" />} detail="" share={0} />;
  const count = period.endings[ending];
  const share = count / period.ended;
  return <ShareBar label={t.names[ending]} value={format.count(count)} detail={format.percent(share)} share={share} />;
}

/**
 * Comment les secrets de la période se sont terminés, dans un ordre fixe : du plus voulu au plus
 * suspect. Rien tant qu'aucun ne s'est terminé, ou quand les chiffres ne sont jamais arrivés.
 */
export function Endings({ store }: { store: ActivityStore }) {
  const t = useMessages(activityMessages).endings;
  const { figures, answer, length } = useStore(store);
  const period = figures?.period;
  if (period === undefined ? answer.problem !== null : period.ended === 0) return null;
  return (
    <Card title={t.title} lead={period === undefined ? <Placeholder className="w-[18ch]" /> : t.total(period.ended, length)}>
      <dl className="mt-6 grid flex-1 content-between gap-5">
        {ENDINGS.map((ending) => (
          <EndingRow key={ending} ending={ending} period={period} />
        ))}
      </dl>
    </Card>
  );
}
