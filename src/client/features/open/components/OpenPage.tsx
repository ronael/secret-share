import { AnimatePresence, m } from "motion/react";
import { useAnnounce } from "../../../core/use-announce";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useLeaveWarning } from "../../../core/use-leave-warning";
import { useStore } from "../../../core/use-store";
import { Column } from "../../../design-system/Column";
import { EASE_EXIT, EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { useMessages } from "../../../i18n/context";
import { openMessages, type Source } from "../messages";
import type { OpenStore } from "../store";
import { endOf, Envelope, isEnd } from "./Envelope";

const PAGE = {
  initial: { opacity: 0, y: 10, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.4, ease: EASE_OUT }, transitionEnd: UNFILTERED },
  exit: { opacity: 0, y: -6, filter: "blur(4px)", transition: { duration: 0.22, ease: EASE_EXIT } },
};

export interface OpenPageProps {
  store: OpenStore;
  /** C'est la réponse à sa propre demande, et non le lien que quelqu'un a envoyé. */
  asked: boolean;
  /** Fermer cet onglet la perdrait : on n'a rien d'autre pour retrouver sa demande. */
  alone: boolean;
  /** Cet écran prend la suite d'un autre, sans que la page se recharge. */
  follows: boolean;
}

/** Ce que les textes doivent savoir de ce lien : voir `Source`. */
function sourceOf(asked: boolean, alone: boolean): Source {
  if (!asked) return "sent";
  return alone ? "asked-here" : "asked";
}

/** Écran d'ouverture : le pli scellé, puis son contenu, ou ce qu'il en reste. */
export function OpenPage({ store, asked, alone, follows }: OpenPageProps) {
  const state = useStore(store);
  const { phase } = state;
  const t = useMessages(openMessages);
  const checking = phase.name === "checking";
  const firstView = !useAnnounce(!checking, follows);
  const sealed = checking || phase.name === "sealed" || phase.name === "opening";
  useLeaveWarning(alone && sealed);

  const source = sourceOf(asked, alone);
  const awaiting = asked ? t.headings.answer.lead : t.titles.sealed;
  const pageTitle = sealed ? awaiting : t.titles.opened;
  useDocumentTitle(isEnd(phase) ? endOf(phase, source, t).lead : pageTitle);
  return (
    <Column>
      <AnimatePresence initial={false}>
        {checking ? null : (
          <m.div key="pli" variants={PAGE} initial="initial" animate="animate" exit="exit">
            <Envelope store={store} state={state} source={source} firstView={firstView} />
          </m.div>
        )}
      </AnimatePresence>
    </Column>
  );
}
