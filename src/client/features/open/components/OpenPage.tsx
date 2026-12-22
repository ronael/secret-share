import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef } from "react";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useStore } from "../../../core/use-store";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";
import type { OpenStore } from "../store";
import { Envelope, isEnd } from "./Envelope";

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

  const opened = phase.name === "text" || phase.name.startsWith("file-");
  const pageTitle = opened ? t.titles.opened : t.titles.sealed;
  useDocumentTitle(isEnd(phase) ? t.end(phase).lead.replace(/\.$/, "") : pageTitle);
  return (
    <div className="gutter mx-auto w-full max-w-[42rem] pt-8 pb-24 sm:pt-[clamp(1.5rem,9svh,5rem)]">
      <AnimatePresence initial={false}>
        {checking ? null : (
          <m.div key="pli" variants={PAGE} initial="initial" animate="animate" exit="exit">
            <Envelope store={store} state={state} firstView={firstView} />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
