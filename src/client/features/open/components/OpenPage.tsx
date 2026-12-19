import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef } from "react";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useStore } from "../../../core/use-store";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";
import type { OpenStore } from "../store";
import { EndView } from "./EndView";
import { Envelope } from "./Envelope";

const PAGE = {
  initial: { opacity: 0, y: 10, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.4, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, y: -6, filter: "blur(4px)", transition: { duration: 0.22, ease: EASE_EXIT } },
};

/** Écran d'ouverture : le pli scellé, puis son contenu, ou ce qu'il en reste. */
export function OpenPage({ store }: { store: OpenStore }) {
  const state = useStore(store);
  const { phase } = state;
  const t = useMessages(openMessages);
  // La première vue (après la vérification) ne prend pas le focus ; les suivantes, si.
  const shown = useRef(false);
  const firstView = !shown.current;
  const checking = phase.name === "checking";
  useEffect(() => {
    if (!checking) shown.current = true;
  }, [checking]);

  const ended = phase.name === "gone" || phase.name === "corrupt" || phase.name === "invalid-link";
  const opened = phase.name === "text" || phase.name.startsWith("file-");
  useDocumentTitle(ended ? t.end(phase).lead.replace(/\.$/, "") : opened ? t.titles.opened : t.titles.sealed);
  return (
    <div className="mx-auto w-full max-w-[42rem] px-5 pt-10 pb-24 sm:px-8 sm:pt-20">
      <AnimatePresence mode="wait" initial={false}>
        {checking ? null : ended ? (
          <m.div key={`fin-${phase.name}`} variants={PAGE} initial="initial" animate="animate" exit="exit">
            <EndView phase={phase} focusOnMount={!firstView} />
          </m.div>
        ) : (
          <m.div key="pli" variants={PAGE} initial="initial" animate="animate" exit="exit">
            <Envelope store={store} state={state} firstView={firstView} />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
