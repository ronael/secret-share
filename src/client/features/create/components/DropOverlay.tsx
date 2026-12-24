import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../design-system/Icon";
import { EASE_EXIT, EASE_OUT } from "../../../design-system/motion";
import { useMessages } from "../../../i18n/context";
import { filesFrom, type IncomingFiles } from "../incoming-files";
import { createMessages } from "../messages";

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

export interface DropOverlayProps {
  enabled: boolean;
  /** Fichiers déjà choisis, auxquels les autres s'ajouteront : le voile le dit avant qu'on lâche. */
  chosen: number;
  onFiles: (incoming: IncomingFiles) => void;
}

/**
 * Glisser des fichiers n'importe où sur la page : un voile flouté confirme
 * qu'on peut les lâcher. Sans ce relais, le navigateur ouvrirait le fichier
 * à la place de la page.
 */
export function DropOverlay({ enabled, chosen, onFiles }: DropOverlayProps) {
  const [over, setOver] = useState(false);
  const t = useMessages(createMessages).drop;
  const depth = useRef(0);
  const drop = useRef(onFiles);
  useEffect(() => {
    drop.current = onFiles;
  }, [onFiles]);

  useEffect(() => {
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth.current += 1;
      if (enabled) setOver(true);
    };
    const move = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = enabled ? "copy" : "none";
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    };
    const release = (event: DragEvent) => {
      if (event.dataTransfer === null || !carriesFiles(event)) return;
      event.preventDefault();
      depth.current = 0;
      setOver(false);
      const incoming = enabled ? filesFrom(event.dataTransfer) : null;
      if (incoming !== null) drop.current(incoming);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", move);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", release);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", move);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", release);
    };
  }, [enabled]);

  return (
    <AnimatePresence>
      {over ? (
        <m.div
          key="voile"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_OUT } }}
          exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE_EXIT } }}
          className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/70 p-4 backdrop-blur-md"
        >
          <m.div
            initial={{ scale: 0.96, y: 6 }}
            animate={{ scale: 1, y: 0, transition: { type: "spring", duration: 0.4, bounce: 0.2 } }}
            exit={{ scale: 0.98, transition: { duration: 0.2, ease: EASE_EXIT } }}
            className="flex size-full max-h-[34rem] max-w-[46rem] flex-col items-center justify-center gap-4 rounded-window bg-card/80 px-6 text-center shadow-[inset_0_0_0_1.5px_var(--seal),0_24px_60px_-20px_hsl(var(--shadow-tint)/0.3)]"
          >
            <span className="grid size-14 place-items-center rounded-full bg-seal text-seal-foreground">
              <Icon name="upload" className="size-6" strokeWidth={1.9} />
            </span>
            <p className="text-heading">{chosen > 0 ? t.more.title : t.title}</p>
            <p className="text-muted-foreground">{chosen > 0 ? t.more.body(chosen) : t.body}</p>
          </m.div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
