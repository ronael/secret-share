import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useStore } from "../../../core/use-store";
import { EASE_EXIT, EASE_OUT } from "../../../design-system/motion";
import type { CreateStore } from "../store";
import { Composer } from "./Composer";
import { DropOverlay } from "./DropOverlay";
import { ResultView } from "./ResultView";

const PAGE = {
  initial: { opacity: 0, y: 10, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.4, ease: EASE_OUT } },
  exit: { opacity: 0, y: -6, filter: "blur(4px)", transition: { duration: 0.22, ease: EASE_EXIT } },
};

/** Écran de création : rédiger, régler, chiffrer, puis recevoir le lien. */
export function CreatePage({ store }: { store: CreateStore }) {
  const state = useStore(store);
  const reduce = useReducedMotion() ?? false;
  // Le texte se chiffre sous les yeux pendant l'envoi ; le lien attend la fin de ce geste.
  const [sealing, setSealing] = useState<{ text: string; finished: boolean } | null>(null);
  const firstView = useRef(true);
  useEffect(() => {
    firstView.current = false;
  }, []);

  useEffect(() => {
    if (state.phase.name === "editing") setSealing(null);
  }, [state.phase]);

  const submit = () => {
    const current = store.get();
    if (current.phase.name !== "editing") return;
    if (current.mode === "text" && current.text.trim() !== "" && !reduce) setSealing({ text: current.text, finished: false });
    void store.submit();
  };

  const { phase } = state;
  const showResult = phase.name === "done" && (sealing === null || sealing.finished);
  const sealingText = sealing !== null && phase.name !== "editing" ? sealing.text : null;

  return (
    <div className="mx-auto w-full max-w-[42rem] px-5 pt-10 pb-24 sm:px-8 sm:pt-20">
      <DropOverlay
        enabled={phase.name === "editing"}
        onFile={(file) => {
          store.setMode("file");
          store.setFile(file);
        }}
      />
      <AnimatePresence mode="wait" initial={false}>
        {showResult && phase.name === "done" ? (
          <m.div key="resultat" variants={PAGE} initial="initial" animate="animate" exit="exit">
            <ResultView result={phase.result} onStartOver={() => store.startOver()} />
          </m.div>
        ) : (
          <m.div key="creation" variants={PAGE} initial="initial" animate="animate" exit="exit">
            <Composer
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
