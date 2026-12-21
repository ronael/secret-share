import { m } from "motion/react";
import { type ReactNode, type Ref, useState } from "react";
import { cn } from "./cn";
import { FIELD_CLASS, FIELD_ON_INK, type FieldControlProps, SECRET_FIELD } from "./Field";
import { EASE_OUT } from "./motion";

// Les paupières sont des courbes de même forme : le tracé se transforme point par point.
const LID_UPPER_OPEN = "M2.5 12C6 5 18 5 21.5 12";
const LID_LOWER_OPEN = "M2.5 12C6 19 18 19 21.5 12";
const LID_SHUT = "M2.5 12C6 16.5 18 16.5 21.5 12";
const LASHES = ["M6.2 14.9l-1.3 2.2", "M12 16.4v2.5", "M17.8 14.9l1.3 2.2"];
const LID = { type: "spring", duration: 0.34, bounce: 0.25 } as const;
const QUICK = { duration: 0.14, ease: EASE_OUT } as const;

export interface PasswordInputProps extends FieldControlProps {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Une opération est en cours avec cette valeur : elle reste lisible, sans pouvoir changer. */
  readOnly?: boolean;
  /** Ce qui précède la saisie, dans le champ (le cachet du pli). */
  leading?: ReactNode;
  tone?: "paper" | "ink";
  /** Ce que fait la touche « Entrée » d'un clavier de téléphone, écrit dessus : ouvrir, ou finir. */
  enterKeyHint?: "go" | "done";
  /** Nom du bouton qui montre ou cache le texte. */
  revealLabel: string;
  ref?: Ref<HTMLInputElement>;
}

/** Champ masqué, avec un œil qui s'ouvre pour montrer ce qui est saisi. */
export function PasswordInput({
  value,
  onValueChange,
  placeholder,
  disabled = false,
  readOnly = false,
  leading,
  tone = "paper",
  revealLabel,
  ref,
  ...control
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const ink = tone === "ink";
  return (
    <div className="relative">
      {leading === undefined ? null : <span className="pointer-events-none absolute inset-y-0 left-2 z-10 grid place-items-center">{leading}</span>}
      <input
        ref={ref}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        {...SECRET_FIELD}
        {...control}
        className={cn(ink ? FIELD_ON_INK : FIELD_CLASS, "h-12 pr-13 font-mono placeholder:font-sans", leading !== undefined && "pl-13")}
      />
      <button
        type="button"
        aria-label={revealLabel}
        aria-pressed={visible}
        aria-controls={control.id}
        disabled={disabled}
        onClick={() => setVisible((shown) => !shown)}
        className={cn(
          // Toute la hauteur du champ répond ; la pastille du survol, elle, reste discrète.
          "absolute inset-y-0 right-0 grid w-12 place-items-center rounded-field",
          "transition-[color,scale] duration-150 ease-out active:scale-[0.92] motion-reduce:active:scale-100",
          "before:absolute before:size-9 before:rounded-full before:transition-colors before:duration-150",
          ink
            ? "text-ink-muted hover:text-ink-foreground hover:before:bg-[oklch(1_0_0/0.08)]"
            : "text-muted-foreground hover:text-foreground hover:before:bg-muted",
          "focus-visible:outline-offset-[-6px] disabled:opacity-50",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="relative size-5 overflow-visible"
        >
          <m.path initial={false} animate={{ d: visible ? LID_UPPER_OPEN : LID_SHUT }} transition={LID} />
          <m.path initial={false} animate={{ d: visible ? LID_LOWER_OPEN : LID_SHUT }} transition={LID} />
          <m.circle
            cx="12"
            cy="12"
            r="2.75"
            initial={false}
            animate={visible ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
            transition={visible ? { scale: { ...LID, delay: 0.06 }, opacity: { ...QUICK, delay: 0.06 } } : QUICK}
            style={{ transformBox: "fill-box", originX: 0.5, originY: 0.5 }}
          />
          {LASHES.map((d, index) => (
            <m.path
              key={d}
              d={d}
              initial={false}
              animate={visible ? { pathLength: 0, opacity: 0 } : { pathLength: 1, opacity: 1 }}
              transition={visible ? QUICK : { duration: 0.2, delay: 0.08 + index * 0.035, ease: EASE_OUT }}
            />
          ))}
        </svg>
      </button>
    </div>
  );
}
