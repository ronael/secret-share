import { type CSSProperties, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  /** Version courte (« 24 h »), montrée quand le conteneur (`@container`) est étroit ; le libellé entier reste lu. */
  short?: string;
  icon?: IconName;
}

export interface SegmentedProps<V extends string> {
  /** Nom du groupe, lu par les lecteurs d'écran. */
  legend: string;
  options: readonly SegmentedOption<V>[];
  /** Le choix courant ; null quand aucun ne l'est, ou ne l'est plus. */
  value: V | null;
  onChange: (value: V) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Choix exclusif en pastilles. Ce sont de vrais boutons radio : les flèches
 * du clavier changent le choix, et la pastille glisse jusqu'à lui. Sans choix,
 * elle s'efface sur place.
 */
export function Segmented<V extends string>({ legend, options, value, onChange, disabled = false, className }: SegmentedProps<V>) {
  const name = useId();
  const track = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null);
  // Pas de glissement à l'affichage : seulement quand le choix change ensuite.
  const [glide, setGlide] = useState(false);

  useLayoutEffect(() => {
    const element = track.current;
    if (element === null) return;
    const measure = () => {
      const checked = element.querySelector<HTMLElement>("[data-checked='true']");
      if (checked !== null) setPill({ x: checked.offsetLeft, width: checked.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);

  useEffect(() => {
    if (pill === null || glide) return;
    const frame = requestAnimationFrame(() => setGlide(true));
    return () => cancelAnimationFrame(frame);
  }, [pill, glide]);

  const pillStyle: CSSProperties =
    pill === null ? { opacity: 0 } : { translate: `${pill.x}px 0`, width: `${pill.width}px`, opacity: value === null ? 0 : 1 };

  return (
    <fieldset disabled={disabled} className={cn("min-w-0 disabled:opacity-60", className)}>
      <legend className="sr-only">{legend}</legend>
      <div ref={track} className="relative isolate inline-flex rounded-full bg-muted p-1 shadow-[inset_0_0_0_1px_var(--control)]">
        <span
          aria-hidden="true"
          style={pillStyle}
          className={cn(
            "absolute top-1 bottom-1 left-0 -z-10 rounded-full bg-raised shadow-raised",
            glide && "transition-[translate,width,opacity] duration-300 ease-drawer motion-reduce:duration-0",
          )}
        />
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              data-checked={checked}
              className={cn(
                "touch-target relative inline-flex h-8 select-none items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium whitespace-nowrap pointer-coarse:h-9",
                "transition-colors duration-200 ease-out has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                checked ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                !disabled && "cursor-pointer",
              )}
            >
              <input type="radio" name={name} value={option.value} checked={checked} onChange={() => onChange(option.value)} className="sr-only" />
              {option.icon ? <Icon name={option.icon} className="size-4" /> : null}
              {option.short === undefined ? (
                <span>{option.label}</span>
              ) : (
                <>
                  <span className="@max-[25rem]:sr-only">{option.label}</span>
                  <span aria-hidden="true" className="@min-[25rem]:hidden">
                    {option.short}
                  </span>
                </>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
