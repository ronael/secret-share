import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useStore } from "../../../core/use-store";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { useMessages } from "../../../i18n/context";
import { createMessages } from "../messages";
import type { CreateStore } from "../store";
import { Composer, type ComposerHandle } from "./Composer";
import { DropOverlay } from "./DropOverlay";
import { ResultView } from "./ResultView";

const SWAP = {
  initial: { opacity: 0, y: 10, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.4, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, y: -6, filter: "blur(4px)", transition: { duration: 0.22, ease: EASE_EXIT } },
};

export interface CreatePanelHandle {
  /** Amène la création à l'écran : le champ du secret, ou le lien s'il vient d'être créé. */
  focus(): void;
}

export interface CreatePanelProps {
  store: CreateStore;
  /** « page » : l'écran de création, avec son titre. « embedded » : posé sous le titre de la page d'accueil. */
  variant: "page" | "embedded";
  ref?: Ref<CreatePanelHandle>;
}

/** Rédiger, régler, chiffrer, puis recevoir le lien : tout le geste de la création. */
export function CreatePanel({ store, variant, ref }: CreatePanelProps) {
  const state = useStore(store);
  const reduce = useReducedMotion() ?? false;
  // Le texte se chiffre sous les yeux pendant l'envoi ; le lien attend la fin de ce geste.
  const [sealing, setSealing] = useState<{ text: string; finished: boolean } | null>(null);
  const firstView = useRef(true);
  const root = useRef<HTMLDivElement>(null);
  const composer = useRef<ComposerHandle>(null);
  useEffect(() => {
    firstView.current = false;
  }, []);

  useEffect(() => {
    if (state.phase.name === "editing") setSealing(null);
  }, [state.phase]);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        const element = root.current;
        if (element === null) return;
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        element.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
        // Le lien créé n'est affiché qu'une fois : on y ramène, sans rien effacer.
        if (store.get().phase.name === "done") element.querySelector<HTMLElement>("h1, h2")?.focus({ preventScroll: true });
        else composer.current?.focus();
      },
    }),
    [store],
  );

  const submit = () => {
    const current = store.get();
    if (current.phase.name !== "editing") return;
    if (current.mode === "text" && current.text.trim() !== "" && !reduce) setSealing({ text: current.text, finished: false });
    void store.submit();
  };

  const { phase } = state;
  const { titles } = useMessages(createMessages);
  useDocumentTitle(phase.name === "done" ? titles.ready : variant === "page" ? titles.create : null);
  const showResult = phase.name === "done" && (sealing === null || sealing.finished);
  const sealingText = sealing !== null && phase.name !== "editing" ? sealing.text : null;

  return (
    <div ref={root} className={variant === "embedded" ? "scroll-my-6" : undefined}>
      <DropOverlay
        enabled={phase.name === "editing"}
        onFile={(file) => {
          store.setMode("file");
          store.setFile(file);
          if (variant === "embedded") root.current?.scrollIntoView({ block: "nearest" });
        }}
      />
      <AnimatePresence mode="wait" initial={false}>
        {showResult && phase.name === "done" ? (
          <m.div key="resultat" variants={SWAP} initial="initial" animate="animate" exit="exit">
            <ResultView result={phase.result} onStartOver={() => store.startOver()} variant={variant} />
          </m.div>
        ) : (
          <m.div key="creation" variants={SWAP} initial="initial" animate="animate" exit="exit">
            <Composer
              handle={composer}
              variant={variant}
              store={store}
              state={state}
              sealingText={sealingText}
              onSealed={() => setSealing((current) => (current === null ? null : { ...current, finished: true }))}
              onSubmit={submit}
              focusOnMount={!firstView.current}
            />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
