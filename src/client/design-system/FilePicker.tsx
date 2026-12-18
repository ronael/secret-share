import { AnimatePresence, m } from "motion/react";
import type { ChangeEvent, Ref } from "react";
import { buttonClass } from "./Button";
import { cn } from "./cn";
import { Icon } from "./Icon";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "./motion";

export interface FilePickerProps {
  file: File | null;
  /** Taille du fichier, déjà mise en forme. */
  sizeText: string | null;
  onFileChange: (file: File | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** Nom du champ, pour les lecteurs d'écran. */
  inputLabel: string;
  title: string;
  hint: string;
  changeLabel: string;
  removeLabel: string;
  describedBy?: string | undefined;
  /** Le champ caché, pour y ramener le focus quand il manque un fichier. */
  inputRef?: Ref<HTMLInputElement>;
}

const SWAP = {
  initial: { opacity: 0, scale: 0.985, filter: "blur(3px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: 0.28, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, scale: 0.985, filter: "blur(3px)", transition: { duration: 0.18, ease: EASE_EXIT } },
};

/** « rapport-final.pdf » → ["rapport-final", ".pdf"] : l'extension reste visible quand le nom est coupé. */
function splitName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  return dot > 0 && name.length - dot <= 10 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}

/**
 * Choix d'un fichier : une grande zone tant qu'il n'y en a pas, puis une
 * ligne qui le présente, avec de quoi le changer ou le retirer.
 */
export function FilePicker({
  file,
  sizeText,
  onFileChange,
  disabled = false,
  invalid = false,
  inputLabel,
  title,
  hint,
  changeLabel,
  removeLabel,
  describedBy,
  inputRef,
}: FilePickerProps) {
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    // Permet de choisir à nouveau le même fichier.
    event.target.value = "";
    if (chosen !== null) onFileChange(chosen);
  };
  const input = (
    <input
      ref={inputRef}
      type="file"
      className="sr-only"
      disabled={disabled}
      onChange={pick}
      aria-label={inputLabel}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
    />
  );
  const [base, extension] = file === null ? ["", ""] : splitName(file.name);

  return (
    <AnimatePresence mode="wait" initial={false}>
      {file === null ? (
        <m.label
          key="vide"
          variants={SWAP}
          initial="initial"
          animate="animate"
          exit="exit"
          className={cn(
            "group flex min-h-56 flex-col items-center justify-center gap-1 rounded-field px-6 py-10 text-center",
            "bg-muted/70 shadow-[inset_0_0_0_1px_var(--border)] transition-[background-color,box-shadow] duration-200 ease-out hover:bg-muted",
            "has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-ring",
            invalid && "shadow-[inset_0_0_0_1.5px_var(--seal)]",
            disabled && "pointer-events-none opacity-60",
          )}
        >
          {input}
          <span className="mb-3 grid size-12 place-items-center rounded-full bg-raised text-foreground shadow-raised transition-transform duration-300 ease-out group-hover:-translate-y-0.5">
            <Icon name="upload" />
          </span>
          <span className="text-[0.9375rem] font-medium">{title}</span>
          <span className="text-sm text-muted-foreground">{hint}</span>
        </m.label>
      ) : (
        <m.div
          key="choisi"
          variants={SWAP}
          initial="initial"
          animate="animate"
          exit="exit"
          className={cn(
            "flex items-center gap-4 rounded-field bg-muted/70 p-3 pr-2 shadow-[inset_0_0_0_1px_var(--border)] sm:p-4 sm:pr-3",
            invalid && "shadow-[inset_0_0_0_1.5px_var(--seal)]",
          )}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-raised shadow-raised">
            <Icon name="file" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 text-[0.9375rem] font-medium">
              <span className="truncate">{base}</span>
              <span className="shrink-0">{extension}</span>
            </span>
            <span className="block text-sm text-muted-foreground tabular-nums">{sizeText}</span>
          </span>
          <label
            className={buttonClass(
              "ghost",
              "sm",
              cn("has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring", disabled && "pointer-events-none opacity-50"),
            )}
          >
            {input}
            {changeLabel}
          </label>
          <button
            type="button"
            aria-label={removeLabel}
            disabled={disabled}
            onClick={() => onFileChange(null)}
            className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-[background-color,color,scale] duration-150 ease-out hover:bg-card hover:text-foreground active:scale-[0.9] disabled:opacity-50"
          >
            <Icon name="close" className="size-[1.125rem]" />
          </button>
        </m.div>
      )}
    </AnimatePresence>
  );
}
