import { type ReactNode, useId } from "react";
import { cn } from "./cn";

export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}

export interface FieldProps {
  label: string;
  /** Visible seulement pour les lecteurs d'écran (quand le contexte suffit à l'œil). */
  hideLabel?: boolean;
  hint?: ReactNode;
  /** Information à droite du libellé, liée au champ (un compteur par exemple). */
  aside?: ReactNode;
  invalid?: boolean;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/** Un champ et son libellé, au-dessus ; l'aide en dessous, liée au champ. */
export function Field({ label, hideLabel = false, hint, aside, invalid = false, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-aide`;
  const asideId = `${id}-info`;
  const describedBy = [aside ? asideId : null, hint ? hintId : null].filter(Boolean).join(" ");
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className={cn("flex items-baseline justify-between gap-4", hideLabel && !aside && "sr-only")}>
        <label htmlFor={id} className={cn("text-[0.9375rem] font-medium tracking-[-0.011em]", hideLabel && "sr-only")}>
          {label}
        </label>
        {aside ? (
          <span id={asideId} className="ml-auto text-sm text-muted-foreground tabular-nums">
            {aside}
          </span>
        ) : null}
      </div>
      {children({
        id,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(invalid ? { "aria-invalid": true as const } : {}),
      })}
      {hint ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Attributs d'un champ de secret : ni correcteur, ni suggestions, ni traduction (le
 * navigateur peut faire les trois en ligne), pas d'extension de relecture, pas de mémorisation.
 */
export const SECRET_FIELD = {
  autoComplete: "off",
  autoCapitalize: "off",
  autoCorrect: "off",
  spellCheck: false,
  translate: "no",
  writingsuggestions: "false",
  "data-gramm": "false",
  "data-gramm_editor": "false",
  "data-enable-grammarly": "false",
  "data-lt-active": "false",
  "data-1p-ignore": "true",
  "data-lpignore": "true",
} as const;

/**
 * Le focus d'un champ : un anneau dessiné en ombre, qui suit l'arrondi. Le contour
 * du navigateur reste caché, mais transparent plutôt qu'absent : en contraste élevé
 * (couleurs forcées), où les ombres disparaissent, il réapparaît.
 */
export const FIELD_FOCUS =
  "focus-visible:outline-hidden focus-visible:shadow-[0_0_0_1.5px_var(--ring),0_0_0_5px_color-mix(in_oklab,var(--ring)_18%,transparent)]";

export const FIELD_CLASS =
  "w-full rounded-field bg-card px-4 text-[0.9375rem] text-foreground shadow-raised " +
  "placeholder:text-muted-foreground transition-[box-shadow,background-color] duration-150 ease-out " +
  "hover:shadow-[0_0_0_1px_var(--border-strong),0_1px_1px_hsl(var(--shadow-tint)/0.06)] " +
  FIELD_FOCUS +
  " " +
  "aria-invalid:shadow-[0_0_0_1.5px_var(--danger),0_0_0_5px_color-mix(in_oklab,var(--danger)_14%,transparent)] " +
  "read-only:bg-muted read-only:text-muted-foreground";
