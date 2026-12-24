import { type ReactNode, useCallback, useEffect } from "react";
import { useAnnounce } from "../../../core/use-announce";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useLast } from "../../../core/use-last";
import { useLeaveWarning } from "../../../core/use-leave-warning";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { Column } from "../../../design-system/Column";
import { Crossfade } from "../../../design-system/Crossfade";
import { ServerChecking, ServerUnreachable } from "../../../design-system/ServerWait";
import { useMessages } from "../../../i18n/context";
import { type AnswerMessages, answerMessages } from "../messages";
import type { AnswerPhase, AnswerState, AnswerStore, Recognized } from "../store";
import { ClosedRequest } from "./ClosedRequest";
import { UndeliveredAnswer } from "./UndeliveredAnswer";
import { Writing } from "./Writing";

/** Ce que l'écran peut montrer : une fois la réponse partie, ou la demande retrouvée par qui l'a faite, un autre prend la suite. */
type ShownPhase = Exclude<AnswerPhase, { name: "delivered" } | Recognized>;
const isShown = (phase: AnswerPhase): phase is ShownPhase => phase.name !== "delivered" && phase.name !== "recognized";

/** Les états qui se partagent un écran : passer de l'un à l'autre ne le remplace pas. */
const SCREENS: Record<ShownPhase["name"], string> = {
  checking: "attente",
  unreachable: "injoignable",
  waiting: "ecrire",
  delivering: "ecrire",
  undelivered: "reessayer",
  closed: "fin",
  unsafe: "fin",
  damaged: "fin",
};

function titleFor(phase: ShownPhase, t: AnswerMessages): string | null {
  switch (phase.name) {
    case "checking":
      return null;
    case "unreachable":
      return t.unreachable.lead;
    case "waiting":
    case "delivering":
      return t.writing.title;
    case "undelivered":
      return t.undelivered.lead;
    default:
      return t.end(phase).lead;
  }
}

export interface AnswerPageProps {
  store: AnswerStore;
  /** De quoi écrire le secret et le déposer. */
  composer: ReactNode;
  /** On a vu le secret se chiffrer : l'écran peut changer. */
  sealed: boolean;
  /** La réponse est partie : le suivi du secret prend la suite. */
  onSent: () => void;
}

/** Écran de la personne à qui l'on demande un secret : savoir qui demande, puis répondre. */
export function AnswerPage({ store, composer, sealed, onSent }: AnswerPageProps) {
  const state = useStore(store);
  const latest = state.phase;
  const phase = useLast(latest, isShown, { name: "checking", slow: false });
  const t = useMessages(answerMessages);
  const announce = useAnnounce(phase.name !== "checking" || phase.slow);
  useDocumentTitle(titleFor(phase, t)?.replace(/\.$/, "") ?? null);
  useReturn(useCallback(() => void store.comeBack(), [store]));
  // Le secret est déposé, mais seule cette page sait encore à qui le donner.
  useLeaveWarning(latest.name === "delivering" || latest.name === "undelivered");

  // Parti au nouvel essai, le secret s'était déjà chiffré sous les yeux de qui l'envoie.
  const sent = latest.name === "delivered" && (sealed || phase.name === "undelivered");
  useEffect(() => {
    if (sent) onSent();
  }, [sent, onSent]);

  return (
    <Column>
      <Crossfade id={phase.name === "checking" && phase.slow ? "longue-attente" : SCREENS[phase.name]}>
        <Screen store={store} state={state} phase={phase} announce={announce} composer={composer} />
      </Crossfade>
    </Column>
  );
}

interface ScreenProps {
  store: AnswerStore;
  state: AnswerState;
  phase: ShownPhase;
  announce: boolean;
  composer: ReactNode;
}

function Screen({ store, state, phase, announce, composer }: ScreenProps) {
  const t = useMessages(answerMessages);
  switch (phase.name) {
    case "checking":
      return phase.slow ? <ServerChecking label={t.checking} /> : null;
    case "unreachable":
      return (
        <ServerUnreachable
          id="reponse-titre"
          {...t.unreachable}
          problem={t.problem(phase.problem)}
          checking={t.checking}
          busy={phase.asking}
          announce={announce}
          onRetry={() => void store.check()}
        />
      );
    case "waiting":
    case "delivering":
      return <Writing store={store} state={state} composer={composer} announce={announce} />;
    case "undelivered":
      return <UndeliveredAnswer store={store} phase={phase} />;
    default:
      return <ClosedRequest store={store} state={state} phase={phase} announce={announce} />;
  }
}
