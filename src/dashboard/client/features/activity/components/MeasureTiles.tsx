import { type CSSProperties, useId } from "react";
import { cn } from "../../../../../client/design-system/cn";
import { Placeholder } from "../../../design-system/Placeholder";
import { useFormat, useMessages } from "../../../i18n/context";
import type { BoardFormat } from "../../../i18n/format";
import { type Measure, MEASURES } from "../choices";
import { activityMessages } from "../messages";
import type { MeasuredPeriod, Period } from "../usecases/period";

/** Une grandeur écrite dans son unité. */
export function written(format: BoardFormat, measure: Measure, value: number): string {
  return measure === "bytes" ? format.size(value) : format.count(value);
}

function Figure({ measure, measured }: { measure: Measure; measured: MeasuredPeriod | undefined }) {
  const format = useFormat();
  if (measured === undefined) return <Placeholder className="w-[2.5ch]" />;
  return written(format, measure, measured.sum ?? 0);
}

/** La pastille du choix : un tiers de la largeur sur un petit écran, de la hauteur sur un grand. */
const PILL = cn(
  "absolute top-0 left-0 -z-10 rounded-field bg-muted transition-[translate] duration-300 ease-drawer motion-reduce:duration-0",
  "h-full w-[calc((100%-0.5rem)/3)] translate-x-[calc(var(--place)*(100%+0.25rem))]",
  "lg:h-[calc((100%-0.5rem)/3)] lg:w-full lg:translate-x-0 lg:translate-y-[calc(var(--place)*(100%+0.25rem))]",
);

/**
 * Trois chiffres, qui sont aussi le choix de ce que montre le graphique : de vrais boutons radio, que
 * les flèches du clavier parcourent. La pastille glisse jusqu'au choix.
 */
export function MeasureTiles({ period, chosen, onChoose }: { period: Period | undefined; chosen: Measure; onChoose: (measure: Measure) => void }) {
  const name = useId();
  const t = useMessages(activityMessages).usage;
  const format = useFormat();
  const place = { "--place": MEASURES.indexOf(chosen) } as CSSProperties;
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{t.choose}</legend>
      <div className="relative isolate -mx-1.5 grid grid-cols-3 gap-1 sm:mx-0 lg:h-full lg:grid-cols-1 lg:grid-rows-3">
        <span aria-hidden="true" style={place} className={PILL} />
        {MEASURES.map((measure) => {
          const change = period?.measures[measure].change ?? null;
          return (
            <label
              key={measure}
              className={cn(
                "flex cursor-pointer flex-col rounded-field px-3 py-3 transition-[color] duration-200 ease-out sm:px-4 lg:justify-center",
                "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                measure !== chosen && "text-muted-foreground hover:text-foreground",
              )}
            >
              <input type="radio" name={name} value={measure} checked={measure === chosen} onChange={() => onChoose(measure)} className="sr-only" />
              {/* Sur un téléphone, un mot par ligne : les trois chiffres se posent alors à la même hauteur. */}
              <span className="w-min text-[0.8125rem] leading-tight sm:w-auto sm:text-sm">{t.measures[measure]}</span>
              <span className="mt-2 flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-2.5">
                <span className="text-[clamp(1.0625rem,5.7vw,1.375rem)] leading-none font-[560] tracking-[-0.03em] whitespace-nowrap text-foreground sm:text-[1.75rem]">
                  <Figure measure={measure} measured={period?.measures[measure]} />
                </span>
                {change === null ? null : <span className="text-[0.8125rem] leading-tight whitespace-nowrap text-muted-foreground tabular-nums">{format.change(change)}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
