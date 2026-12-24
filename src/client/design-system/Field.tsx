import { type ReactNode, useId } from "react";
import { cn } from "./cn";
import { Crossfade } from "./Crossfade";
import { Icon } from "./Icon";
import { useArrivals } from "./use-arrivals";

export interface FieldControlProps {
  id: string;
  "aria-describedby": string;
  "aria-invalid"?: true;
}

export interface FieldProps {
  label: string;
  /** Visible seulement pour les lecteurs d'écran (quand le contexte suffit à l'œil). */
  hideLabel?: boolean;
  hint: string;
  /** Ce qui empêche de continuer. Prend la place de l'aide, sans rien pousser, et s'annonce aussitôt. */
  error?: string | null;
  /** Sur une surface d'encre (le pli), les textes s'éclaircissent. */
  tone?: "paper" | "ink";
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/** Un champ, son libellé au-dessus ; en dessous, l'aide ou ce qui ne va pas, lié au champ. */
export function Field({ label, hideLabel = false, hint, error = null, tone = "paper", className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-aide`;
  const ink = tone === "ink";
  const arrivals = useArrivals(error !== null);
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : cn("text-sm font-medium", ink && "text-ink-foreground")}>
        {label}
      </label>
      {children({ id, "aria-describedby": noteId, ...(error === null ? {} : { "aria-invalid": true as const }) })}
      <div id={noteId} className="text-sm">
        <Crossfade id={error === null ? "aide" : `souci ${arrivals}`}>
          {error === null ? (
            <p className={ink ? "text-ink-muted" : "text-muted-foreground"}>{hint}</p>
          ) : (
            <p role="alert" className={cn("flex items-start gap-1.5", ink ? "text-ink-danger" : "text-danger-text")}>
              <Icon name="alert" className="mt-0.5 size-4" />
              {error}
            </p>
          )}
        </Crossfade>
      </div>
    </div>
  );
}

/**
 * Attributs d'un mot de passe à soi : ni correcteur, ni suggestions, ni traduction (le
 * navigateur peut faire les trois en ligne), pas d'extension de relecture.
 */
export const REMEMBERED_FIELD = {
  autoCapitalize: "off",
  autoCorrect: "off",
  spellCheck: false,
  translate: "no",
  writingsuggestions: "false",
  "data-gramm": "false",
  "data-gramm_editor": "false",
  "data-enable-grammarly": "false",
  "data-lt-active": "false",
} as const;

/** Attributs d'un champ de secret : les mêmes, et pas de mémorisation non plus. Chaque gestionnaire de mots de passe a le sien. */
export const SECRET_FIELD = {
  ...REMEMBERED_FIELD,
  autoComplete: "off",
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-protonpass-ignore": "true",
  "data-form-type": "other",
} as const;

/**
 * Le focus d'un champ : un anneau dessiné en ombre, qui suit l'arrondi. Le contour
 * du navigateur reste caché, mais transparent plutôt qu'absent : en contraste élevé
 * (couleurs forcées), où les ombres disparaissent, il réapparaît.
 */
const FIELD_FOCUS =
  "focus-visible:outline-hidden focus-visible:shadow-[0_0_0_1.5px_var(--ring),0_0_0_5px_color-mix(in_oklab,var(--ring)_18%,transparent)]";

/** Texte d'un champ : 15 px, mais 16 px sous le doigt, en dessous de quoi un iPhone agrandit toute la page. */
export const FIELD_TEXT = "text-[0.9375rem] pointer-coarse:text-base";

export const FIELD_CLASS =
  "w-full rounded-field bg-card px-4 text-foreground " +
  "shadow-[0_0_0_1px_var(--control),0_1px_1px_hsl(var(--shadow-tint)/0.06),0_2px_6px_-1px_hsl(var(--shadow-tint)/0.08)] " +
  FIELD_TEXT +
  " " +
  "placeholder:text-muted-foreground transition-[box-shadow,background-color] duration-150 ease-out " +
  "hover:shadow-[0_0_0_1px_var(--control-hover),0_1px_1px_hsl(var(--shadow-tint)/0.06)] " +
  FIELD_FOCUS +
  " " +
  "aria-invalid:shadow-[0_0_0_1.5px_var(--danger),0_0_0_5px_color-mix(in_oklab,var(--danger)_14%,transparent)]";

/** Le même champ, posé sur une surface d'encre. */
export const FIELD_ON_INK =
  "w-full rounded-field bg-ink-raised px-4 text-ink-foreground shadow-[0_0_0_1px_var(--ink-control)] " +
  FIELD_TEXT +
  " " +
  "placeholder:text-ink-muted transition-[box-shadow,background-color] duration-150 ease-out " +
  "hover:shadow-[0_0_0_1px_var(--ink-control-hover)] " +
  "focus-visible:outline-hidden focus-visible:shadow-[0_0_0_1.5px_var(--ink-muted),0_0_0_5px_color-mix(in_oklab,var(--ink-muted)_20%,transparent)] " +
  "aria-invalid:shadow-[0_0_0_1.5px_var(--ink-danger),0_0_0_5px_color-mix(in_oklab,var(--ink-danger)_16%,transparent)]";
