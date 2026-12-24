import { AnimatePresence, m, useIsPresent, useReducedMotion } from "motion/react";
import { type Ref, useEffect, useRef, useState } from "react";
import { AutoHeight } from "./AutoHeight";
import { splitFileName } from "./file-name";
import { ENTER, EXIT } from "./motion";
import { RemoveButton } from "./RemoveButton";
import { ScrollArea } from "./ScrollArea";

export interface PickedFile {
  /** Le même tant que le fichier est là : sa ligne le suit quand une autre s'en va. */
  id: number;
  name: string;
  /** Sa taille, déjà mise en forme. */
  size: string;
}

export interface FileRowsProps {
  files: readonly PickedFile[];
  label: string;
  removeLabel: (name: string) => string;
  onRemove: (file: PickedFile) => void;
  crossRef: (file: PickedFile) => Ref<HTMLButtonElement>;
  disabled: boolean;
  className?: string | undefined;
}

/**
 * Les fichiers choisis, un par ligne, dans une hauteur bornée. Ceux qui arrivent se rangent en
 * bas : la liste s'allonge d'un seul geste, puis défile jusqu'à eux. Une ligne retirée se referme.
 */
export function FileRows({ files, label, removeLabel, onRemove, crossRef, disabled, className }: FileRowsProps) {
  const [known, setKnown] = useState({ count: files.length, arrivals: 0 });
  if (known.count !== files.length) {
    setKnown({ count: files.length, arrivals: known.arrivals + (files.length > known.count ? 1 : 0) });
  }
  const list = useRef<HTMLUListElement>(null);
  const reduce = useReducedMotion() ?? false;
  useEffect(() => {
    if (known.arrivals > 0) list.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [known.arrivals, reduce]);

  return (
    <AutoHeight step={String(known.arrivals)}>
      <ScrollArea label={label} className={className}>
        <ul ref={list} aria-label={label}>
          <AnimatePresence initial={false}>
            {files.map((file) => (
              <Row key={file.id} file={file} removeLabel={removeLabel(file.name)} onRemove={() => onRemove(file)} crossRef={crossRef(file)} disabled={disabled} />
            ))}
          </AnimatePresence>
        </ul>
      </ScrollArea>
    </AutoHeight>
  );
}

interface RowProps {
  file: PickedFile;
  removeLabel: string;
  onRemove: () => void;
  crossRef: Ref<HTMLButtonElement>;
  disabled: boolean;
}

function Row({ file, removeLabel, onRemove, crossRef, disabled }: RowProps) {
  const present = useIsPresent();
  const reduce = useReducedMotion() ?? false;
  const [base, extension] = splitFileName(file.name);
  return (
    <m.li
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: ENTER }}
      // Mouvement réduit : la ligne s'efface, puis sa place se referme d'un coup.
      exit={{ opacity: 0, ...(reduce ? {} : { height: 0 }), transition: EXIT }}
      className="overflow-y-clip"
    >
      <div className="flex h-10 items-center gap-3 border-t border-border pr-0.5 pl-4 pointer-coarse:h-11 pointer-coarse:pr-0">
        <span translate="no" title={file.name} className="flex min-w-0 grow text-sm">
          <span className="truncate">{base}</span>
          <span className="max-w-full shrink-0 truncate">{extension}</span>
        </span>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{file.size}</span>
        {/* L'anneau du focus reste dans la ligne : au-delà, elle le couperait. */}
        <RemoveButton ref={crossRef} label={removeLabel} onClick={onRemove} disabled={disabled || !present} className="-outline-offset-3" />
      </div>
    </m.li>
  );
}
