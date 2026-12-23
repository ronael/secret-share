import type { CSSProperties, ReactNode } from "react";
import { cn } from "../../../client/design-system/cn";
import { Bubble } from "./Bubble";
import { useInspect } from "./use-inspect";

/** `broken` : ce qui devait passer a échoué ; `missing` : cela n'a pas eu lieu ; `none` : rien n'était attendu. */
export type StripState = "good" | "broken" | "missing" | "none";

export interface StripCell {
  readonly id: string;
  readonly state: StripState;
  /** « samedi 19 décembre ». */
  readonly name: string;
  /** « Réussi ». */
  readonly text: string;
}

const CELL = "absolute inset-x-0 rounded-[3px] transition-colors duration-200";

/** La forme change avec l'état, pas seulement la couleur : pleine, brisée en deux, vide, ou à peine posée. */
function Face({ state }: { state: StripState }) {
  switch (state) {
    case "good":
      return <span className={cn(CELL, "inset-y-0 bg-bar")} />;
    case "broken":
      return (
        <>
          <span className={cn(CELL, "top-0 bottom-[calc(50%+1.5px)] bg-danger")} />
          <span className={cn(CELL, "top-[calc(50%+1.5px)] bottom-0 bg-danger")} />
        </>
      );
    case "missing":
      return <span className={cn(CELL, "inset-y-0 shadow-[inset_0_0_0_1.5px_var(--control)]")} />;
    case "none":
      return <span className={cn(CELL, "inset-y-[calc(50%-1.5px)] bg-border-strong")} />;
  }
}

/** Une case par jour, du plus ancien au plus récent, à parcourir comme un graphique. */
export function StatusStrip({ label, cells, from, to }: { label: string; cells: readonly StripCell[]; from: string; to: string }) {
  const { index, plot, slider } = useInspect(cells.length, (place) => `${cells[place]?.name ?? ""}, ${cells[place]?.text ?? ""}`);
  const shown = index === null ? undefined : cells[index];
  const tracks: CSSProperties = { gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` };
  return (
    <div>
      {/* La zone sensible dépasse les cases, en haut et en bas : 44 px sous le doigt. */}
      <div
        {...plot}
        className="relative -my-1.5 touch-pan-y rounded-[6px] py-1.5 outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring"
      >
        <input {...slider} aria-label={label} className="sr-only" />
        <div aria-hidden="true" style={tracks} className="grid h-8">
          {cells.map((cell, place) => (
            <span
              key={cell.id}
              style={{ transitionDelay: `${(place / cells.length) * 160}ms` }}
              className={cn(
                "relative mx-[max(1px,12%)] transition-[opacity,scale] duration-240 ease-out starting:scale-y-40 starting:opacity-0 motion-reduce:transition-none",
                index !== null && place !== index && "opacity-55 duration-120! delay-0!",
              )}
            >
              <Face state={cell.state} />
            </span>
          ))}
        </div>
        <Bubble at={index === null ? null : (index + 0.5) / cells.length} place="bottom-full mb-1" className="whitespace-nowrap">
          <Label cell={shown} />
        </Bubble>
      </div>
      <div aria-hidden="true" className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>{from}</span>
        <span>{to}</span>
      </div>
    </div>
  );
}

function Label({ cell }: { cell: StripCell | undefined }): ReactNode {
  if (cell === undefined) return null;
  return (
    <>
      <span className="block text-ink-muted">{cell.name}</span>
      <span className="mt-0.5 block font-medium">{cell.text}</span>
    </>
  );
}
