import { AnimatePresence, m } from "motion/react";
import { type ChangeEvent, type ReactNode, type RefObject, useEffect, useId, useRef } from "react";
import { flushSync } from "react-dom";
import { AutoHeight } from "./AutoHeight";
import { cn } from "./cn";
import { Crossfade } from "./Crossfade";
import { FileRows, type PickedFile } from "./FileRows";
import { splitFileName } from "./file-name";
import { Icon, type IconName } from "./Icon";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "./motion";
import { RemoveButton } from "./RemoveButton";

export type { PickedFile };

export interface FilePickerProps {
  files: readonly PickedFile[];
  /** À partir de deux fichiers : le nom sous lequel ils partent ensemble, et leur taille en tout. */
  bundle: { name: string; size: string };
  onAdd: (files: File[]) => void;
  onRemove: (id: number) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** À quoi sert la zone, pour les lecteurs d'écran ; ce qu'elle affiche est lu à la suite. */
  inputLabel: string;
  /** L'invite à la souris (« Déposez… »), et celle du doigt, qui ne dépose rien (« Choisissez… »). */
  title: string;
  touchTitle: string;
  hint: string;
  touchHint: string;
  addLabel: string;
  removeLabel: string;
  /** La croix d'une ligne dit quel fichier elle retire. */
  removeNamedLabel: (name: string) => string;
  listLabel: string;
  describedBy?: string | undefined;
  /** Le champ caché : le focus y va quand il manque un fichier, ou quand on retire le dernier. */
  inputRef: RefObject<HTMLInputElement | null>;
  /** La hauteur de la zone tant qu'elle ne porte pas de liste. */
  className?: string;
  /** La hauteur que la liste ne dépasse pas : au-delà, elle défile. */
  listClassName?: string;
}

const FACE = {
  initial: { opacity: 0, scale: 0.97, filter: "blur(3px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: 0.28, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, scale: 0.97, filter: "blur(3px)", transition: { duration: 0.18, ease: EASE_EXIT } },
};

/**
 * Le cadre, tracé par-dessus tout le reste : ni la liste qui défile ni le survol ne le couvrent.
 * C'est une ombre ; les couleurs forcées effacent les ombres, et c'est alors un trait.
 */
const FRAME =
  "relative rounded-field bg-muted/70 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-3 " +
  "after:pointer-events-none after:absolute after:inset-0 after:rounded-field after:transition-shadow after:duration-200 after:ease-out forced-colors:after:border";
const FRAME_EDGE = "after:shadow-[inset_0_0_0_1px_var(--control)] has-[label:hover]:after:shadow-[inset_0_0_0_1px_var(--control-hover)] has-[input:focus-visible]:outline-ring";
const FRAME_INVALID = "after:shadow-[inset_0_0_0_1.5px_var(--danger)] has-[input:focus-visible]:outline-danger";

function Tile({ icon, className }: { icon: IconName; className: string }) {
  return (
    <span className={cn("grid size-11 place-items-center bg-raised text-foreground shadow-raised", className)}>
      <Icon name={icon} />
    </span>
  );
}

/**
 * Donne au champ caché le nom des fichiers choisis. Un lecteur d'écran lit aussi ce que le
 * navigateur sait du champ : vidé, il disait « Aucun fichier choisi » juste après leur nom. Ces
 * fichiers-là sont vides, et ne servent qu'à cela : on peut choisir le même une seconde fois.
 */
function nameFiles(input: HTMLInputElement, files: readonly PickedFile[]): void {
  const named = new DataTransfer();
  for (const { name } of files) named.items.add(new File([], name));
  input.files = named.files;
}

/** Le nom, dont l'extension reste visible même quand il est coupé. */
function FileName({ name }: { name: string }) {
  const [base, extension] = splitFileName(name);
  return (
    <span translate="no" title={name} className="flex max-w-full min-w-0 text-[0.9375rem] font-medium">
      <span className="truncate">{base}</span>
      <span className="max-w-full shrink-0 truncate">{extension}</span>
    </span>
  );
}

/**
 * Choix d'un ou de plusieurs fichiers. Vide ou avec un seul fichier, la zone ne change pas de
 * taille. À partir de deux, elle montre l'archive qui les réunira, et leur liste dessous. Cliquer
 * dessus en ajoute toujours ; une croix les retire. Sur téléphone, tout tient sur une ligne :
 * l'icône, puis le texte.
 */
export function FilePicker({
  files,
  bundle,
  onAdd,
  onRemove,
  disabled = false,
  invalid = false,
  inputLabel,
  title,
  touchTitle,
  hint,
  touchHint,
  addLabel,
  removeLabel,
  removeNamedLabel,
  listLabel,
  describedBy,
  inputRef,
  className,
  listClassName,
}: FilePickerProps) {
  const inputId = useId();
  const crosses = useRef(new Map<number, HTMLButtonElement>());
  const crossRef = (file: PickedFile) => (cross: HTMLButtonElement) => {
    crosses.current.set(file.id, cross);
    return () => {
      // D'un écran à l'autre, la croix d'un même fichier change : l'ancienne n'emporte pas la nouvelle.
      if (crosses.current.get(file.id) === cross) crosses.current.delete(file.id);
    };
  };

  useEffect(() => {
    if (inputRef.current !== null) nameFiles(inputRef.current, files);
  }, [files, inputRef]);

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(event.target.files ?? [])];
    // Le navigateur a remplacé les fichiers du champ par ceux qu'on vient de choisir : ils s'ajoutent aux autres.
    nameFiles(event.target, files);
    if (chosen.length > 0) onAdd(chosen);
  };

  // La croix pressée s'en va avec son fichier : le focus passe à celle d'à côté, sinon à la zone.
  const remove = (file: PickedFile) => {
    const index = files.indexOf(file);
    const neighbour = files[index + 1] ?? files[index - 1];
    flushSync(() => onRemove(file.id));
    const next = neighbour === undefined ? undefined : crosses.current.get(neighbour.id);
    (next ?? inputRef.current)?.focus();
  };

  const [file] = files;
  const several = files.length > 1;
  const detail = (size: string): ReactNode => (
    <span className="text-sm text-muted-foreground tabular-nums">
      {size}
      {disabled ? null : (
        <>
          {" · "}
          <span className="text-foreground underline decoration-border-strong underline-offset-[0.2em]">{addLabel}</span>
        </>
      )}
    </span>
  );
  const zone = cn("group w-full cursor-pointer text-left transition-colors duration-200 ease-out hover:bg-muted", disabled && "pointer-events-none");

  return (
    <div className={cn(FRAME, invalid ? FRAME_INVALID : FRAME_EDGE)}>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        className="sr-only"
        disabled={disabled}
        onChange={pick}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
      />
      {/* D'un fichier à plusieurs, le cadre s'ouvre en glissant, puis se referme de même. */}
      <AutoHeight step={several ? "plusieurs" : "un"}>
        <Crossfade id={several ? "plusieurs" : "un"}>
          {several ? (
            <>
              <label htmlFor={inputId} className={cn(zone, "grid min-h-19 grid-cols-[auto_minmax(0,1fr)] content-center gap-x-3.5 rounded-t-field px-4 py-2.5 sm:min-h-16")}>
                <span className="sr-only">{inputLabel}</span>
                <Tile icon="files" className="row-span-2 rounded-[12px]" />
                <FileName name={bundle.name} />
                {detail(bundle.size)}
              </label>
              <FileRows
                files={files}
                label={listLabel}
                removeLabel={removeNamedLabel}
                onRemove={remove}
                crossRef={crossRef}
                disabled={disabled}
                className={listClassName}
              />
            </>
          ) : (
            <div className="relative">
              <label htmlFor={inputId} className={cn(zone, "grid place-items-center rounded-field px-4 py-3 sm:px-6 sm:text-center", className)}>
                <span className="sr-only">{inputLabel}</span>
                <AnimatePresence initial={false}>
                  <m.span
                    key={file === undefined ? "vide" : "choisi"}
                    variants={FACE}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className={cn(
                      "col-start-1 row-start-1 grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 sm:grid-cols-1 sm:justify-items-center",
                      file !== undefined && "max-sm:pr-9",
                    )}
                  >
                    {file === undefined ? (
                      <>
                        <Tile
                          icon="upload"
                          className="row-span-2 rounded-full transition-transform duration-300 ease-out group-hover:-translate-y-0.5 sm:row-span-1 sm:mb-3"
                        />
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
                        <Tile icon="file" className="row-span-2 rounded-[12px] sm:row-span-1 sm:mb-3" />
                        <FileName name={file.name} />
                        {detail(file.size)}
                      </>
                    )}
                  </m.span>
                </AnimatePresence>
              </label>
              {file === undefined ? null : (
                <RemoveButton
                  ref={crossRef(file)}
                  label={removeLabel}
                  disabled={disabled}
                  onClick={() => remove(file)}
                  className="absolute right-1.5 max-sm:inset-y-0 max-sm:my-auto sm:top-1.5"
                />
              )}
            </div>
          )}
        </Crossfade>
      </AutoHeight>
    </div>
  );
}
