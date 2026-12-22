import { AnimatePresence, m } from "motion/react";
import type { ChangeEvent, Ref } from "react";
import { cn } from "./cn";
import { splitFileName } from "./file-name";
import { Icon } from "./Icon";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "./motion";

export interface FilePickerProps {
  file: File | null;
  /** Taille du fichier, déjà mise en forme. */
  sizeText: string | null;
  onFileChange: (file: File | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** À quoi sert la zone, pour les lecteurs d'écran ; ce qu'elle affiche est lu à la suite. */
  inputLabel: string;
  /** L'invite à la souris (« Déposez… »), et celle du doigt, qui ne dépose rien (« Choisissez… »). */
  title: string;
  touchTitle: string;
  hint: string;
  touchHint: string;
  changeLabel: string;
  removeLabel: string;
  describedBy?: string | undefined;
  /** Le champ caché, pour y ramener le focus quand il manque un fichier. */
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
}

const FACE = {
  initial: { opacity: 0, scale: 0.97, filter: "blur(3px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: 0.28, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, scale: 0.97, filter: "blur(3px)", transition: { duration: 0.18, ease: EASE_EXIT } },
};

/**
 * Choix d'un fichier : une seule zone, vide puis remplie par le fichier choisi, sans
 * changer de taille. Cliquer dessus ouvre le choix dans les deux cas ; la croix retire
 * le fichier. L'extension reste visible, même quand le nom est coupé. Sur téléphone, tout
 * tient sur une ligne : l'icône, puis le texte.
 */
export function FilePicker({
  file,
  sizeText,
  onFileChange,
  disabled = false,
  invalid = false,
  inputLabel,
  title,
  touchTitle,
  hint,
  touchHint,
  changeLabel,
  removeLabel,
  describedBy,
  inputRef,
  className,
}: FilePickerProps) {
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    // Permet de choisir à nouveau le même fichier.
    event.target.value = "";
    if (chosen !== null) onFileChange(chosen);
  };
  const [base, extension] = file === null ? ["", ""] : splitFileName(file.name);

  return (
    <div className="relative">
      <label
        className={cn(
          "group grid w-full place-items-center rounded-field bg-muted/70 px-4 py-3 text-left sm:px-6 sm:text-center",
          "transition-[background-color,box-shadow,opacity] duration-200 ease-out hover:bg-muted",
          "has-focus-visible:outline-2 has-focus-visible:outline-offset-3",
          invalid
            ? "shadow-[inset_0_0_0_1.5px_var(--danger)] has-focus-visible:outline-danger"
            : "shadow-[inset_0_0_0_1px_var(--control)] hover:shadow-[inset_0_0_0_1px_var(--control-hover)] has-focus-visible:outline-ring",
          disabled && "pointer-events-none",
          className,
        )}
      >
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          disabled={disabled}
          onChange={pick}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
        />
        <span className="sr-only">{inputLabel}</span>
        <AnimatePresence initial={false}>
          <m.span
            key={file === null ? "vide" : "choisi"}
            variants={FACE}
            initial="initial"
            animate="animate"
            exit="exit"
            className={cn(
              "col-start-1 row-start-1 grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 sm:grid-cols-1 sm:justify-items-center",
              file !== null && "max-sm:pr-9",
            )}
          >
            <span
              className={cn(
                "row-span-2 grid size-11 place-items-center bg-raised text-foreground shadow-raised sm:row-span-1 sm:mb-3",
                file === null ? "rounded-full transition-transform duration-300 ease-out group-hover:-translate-y-0.5" : "rounded-[12px]",
              )}
            >
              <Icon name={file === null ? "upload" : "file"} />
            </span>
            {file === null ? (
              <>
                <span className="text-[0.9375rem] font-medium">
                  <span className="pointer-coarse:hidden">{title}</span>
                  <span className="not-pointer-coarse:hidden">{touchTitle}</span>
                </span>
                <span className="text-sm text-muted-foreground">
                  <span className="pointer-coarse:hidden">{hint}</span>
                  <span className="not-pointer-coarse:hidden">{touchHint}</span>
                </span>
              </>
            ) : (
              <>
                <span translate="no" title={file.name} className="flex max-w-full min-w-0 text-[0.9375rem] font-medium">
                  <span className="truncate">{base}</span>
                  <span className="shrink-0">{extension}</span>
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {sizeText}
                  {disabled ? null : (
                    <>
                      {" · "}
                      <span className="text-foreground underline decoration-border-strong underline-offset-[0.2em]">{changeLabel}</span>
                    </>
                  )}
                </span>
              </>
            )}
          </m.span>
        </AnimatePresence>
      </label>
      {file === null ? null : (
        <button
          type="button"
          aria-label={removeLabel}
          title={removeLabel}
          disabled={disabled}
          onClick={() => onFileChange(null)}
          className={cn(
            "absolute right-1.5 grid size-9 place-items-center rounded-full text-muted-foreground max-sm:inset-y-0 max-sm:my-auto sm:top-1.5 pointer-coarse:size-11",
            "transition-[background-color,color,scale,opacity] duration-150 ease-out hover:bg-raised hover:text-foreground active:scale-[0.92] disabled:opacity-0 motion-reduce:active:scale-100",
          )}
        >
          <Icon name="close" className="size-[1.125rem]" />
        </button>
      )}
    </div>
  );
}
