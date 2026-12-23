import type { CSSProperties, ReactNode } from "react";
import { cn } from "../../../client/design-system/cn";
import { Bubble } from "./Bubble";
import { roundTicks } from "./scale";
import { useInspect } from "./use-inspect";

export interface ChartBar {
  readonly id: string;
  /** Son nom entier, dans la bulle et pour les lecteurs d'écran : « mercredi 23 décembre ». */
  readonly name: string;
  /** Ce qui s'écrit dessous ; null pour ne rien écrire, quand la place manque. */
  readonly tick: string | null;
  /** Null : on ne sait pas. Une barre à zéro, elle, dit zéro. */
  readonly value: number | null;
  /** La valeur écrite : « 1,2 Go ». */
  readonly text: string;
  /** Ce que seule la bulle montre, dit à la suite aux lecteurs d'écran : « 3 erreurs ». */
  readonly note?: string | undefined;
  /** Celle du moment : en ambre, sa valeur écrite au-dessus quand les colonnes sont assez larges. */
  readonly current: boolean;
}

export interface BarChartProps {
  /** Ce que montrent les barres : « Secrets créés, jour par jour ». */
  readonly label: string;
  readonly bars: readonly ChartBar[];
  /** Écrit une graduation. */
  readonly format: (value: number) => string;
  /** Des unités entières : pas de graduation à 0,5. */
  readonly whole: boolean;
  /** Ce que montre la bulle d'une barre. */
  readonly renderDetails: (index: number) => ReactNode;
  /** Les titres des deux colonnes du tableau que lisent les lecteurs d'écran. */
  readonly columns: readonly [string, string];
}

/** Le pourcentage de la hauteur que laisse vide une barre ; une valeur minuscule reste visible. */
function gapAbove(value: number, max: number): number {
  return value === 0 || max === 0 ? 100 : 100 - Math.max((value / max) * 100, 1);
}

/** Au-delà, une valeur écrite au-dessus d'une barre mordrait sur ses voisines. */
const ROOMY_COUNT = 12;
const STAGGER_MS = 140;
/** Chaque barre glisse derrière le bord de sa colonne : son arrondi n'est jamais étiré. */
const RISE = "transition-[translate] duration-280 ease-out starting:translate-y-full motion-reduce:transition-none";

function Bar({ bar, max, delay, labelled }: { bar: ChartBar; max: number; delay: number; labelled: boolean }) {
  if (bar.value === null) return null;
  const moved: CSSProperties = { translate: `0 ${gapAbove(bar.value, max)}%`, transitionDelay: `${delay}ms` };
  return (
    <>
      <div className="absolute inset-y-0 left-1/2 w-[72%] max-w-9 -translate-x-1/2 overflow-hidden">
        <div style={moved} className={cn("absolute inset-0 rounded-t-[4px]", RISE, bar.current ? "bg-seal contrast-more:shadow-[inset_0_0_0_1.5px_var(--seal-text)]" : "bg-bar")} />
      </div>
      {labelled ? (
        <div aria-hidden="true" style={moved} className={cn("pointer-events-none absolute inset-0", RISE)}>
          {/* Au milieu de sa colonne si le texte y tient, sinon calé à droite : c'est la dernière. */}
          <span className="absolute right-0 bottom-full mb-1 flex min-w-full justify-center">
            {/* Son fond efface la graduation qui passerait derrière les chiffres. */}
            <span className="rounded-[4px] bg-card px-1 text-sm font-medium whitespace-nowrap tabular-nums">{bar.text}</span>
          </span>
        </div>
      ) : null}
    </>
  );
}

const said = ({ text, note }: ChartBar) => (note === undefined ? text : `${text}, ${note}`);

/**
 * Des barres, une par jour. Le survol, le doigt ou les flèches du clavier parcourent les jours ;
 * un tableau dit la même chose aux lecteurs d'écran.
 */
export function BarChart({ label, bars, format, whole, renderDetails, columns }: BarChartProps) {
  const describe = (index: number) => {
    const bar = bars[index];
    return bar === undefined ? "" : `${bar.name}, ${said(bar)}`;
  };
  const { index, plot, slider } = useInspect(bars.length, describe);
  const max = Math.max(0, ...bars.map(({ value }) => value ?? 0));
  const ticks = roundTicks(max, whole);
  const tracks: CSSProperties = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` };
  return (
    <figure
      aria-label={label}
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-[6px] outline-offset-6 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring"
    >
      <div aria-hidden="true" className="relative mt-7 h-48 text-right text-xs text-muted-foreground tabular-nums sm:h-56">
        {/* La plus longue tient la largeur ; chacune se pose en face de son trait. */}
        <span className="invisible block h-0">{format(ticks.at(-1) ?? 0)}</span>
        {ticks.map((tick) => (
          <span key={tick} style={{ bottom: `${max === 0 ? 0 : (tick / max) * 100}%` }} className="absolute right-0 translate-y-1/2 leading-none whitespace-nowrap">
            {format(tick)}
          </span>
        ))}
      </div>
      <div {...plot} className="relative mt-7 h-48 touch-pan-y sm:h-56">
        <input {...slider} aria-label={label} className="sr-only" />
        <div aria-hidden="true" className="absolute inset-0">
          {ticks.slice(1).map((tick) => (
            <div key={tick} style={{ bottom: `${(tick / max) * 100}%` }} className="absolute inset-x-0 h-px bg-border" />
          ))}
          <div style={tracks} className="absolute inset-0 grid">
            {bars.map((bar, place) => (
              <div
                key={bar.id}
                className={cn("relative border-b border-border-strong", bar.value === null && "border-dashed", place === index && "bg-[color-mix(in_oklab,var(--muted)_70%,transparent)]")}
              >
                <Bar bar={bar} max={max} delay={(place / bars.length) * STAGGER_MS} labelled={bar.current && bars.length <= ROOMY_COUNT} />
              </div>
            ))}
          </div>
        </div>
        <Bubble at={index === null ? null : (index + 0.5) / bars.length} place="top-0" className="w-48">
          {index === null ? null : renderDetails(index)}
        </Bubble>
      </div>
      <div aria-hidden="true" style={tracks} className="col-start-2 mt-2.5 grid text-xs text-muted-foreground tabular-nums">
        {bars.map((bar) => (
          <span key={bar.id} className={cn("mx-auto flex w-0 justify-center whitespace-nowrap", bar.current && "font-medium text-foreground")}>
            {bar.tick}
          </span>
        ))}
      </div>
      {/* Un tableau ne se laisse pas réduire à un pixel : c'est ce qui l'entoure qui le cache. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{columns[0]}</th>
              <th scope="col">{columns[1]}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((bar) => (
              <tr key={bar.id}>
                <th scope="row">{bar.name}</th>
                <td>{said(bar)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
