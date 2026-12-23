import { AnimatePresence, m } from "motion/react";
import { useAnnounce } from "../../../core/use-announce";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useStore } from "../../../core/use-store";
import { Column } from "../../../design-system/Column";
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
  const checking = phase.name === "checking";
  const firstView = !useAnnounce(!checking);

  const opened = phase.name === "text" || phase.name.startsWith("file-");
  const pageTitle = opened ? t.titles.opened : t.titles.sealed;
  useDocumentTitle(isEnd(phase) ? t.end(phase).lead.replace(/\.$/, "") : pageTitle);
  return (
    <Column>
      <AnimatePresence initial={false}>
        {checking ? null : (
          <m.div key="pli" variants={PAGE} initial="initial" animate="animate" exit="exit">
            <Envelope store={store} state={state} firstView={firstView} />
          </m.div>
        )}
      </AnimatePresence>
    </Column>
  );
}
