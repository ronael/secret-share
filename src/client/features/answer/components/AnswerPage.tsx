import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useAnnounce } from "../../../core/use-announce";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useLeaveWarning } from "../../../core/use-leave-warning";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { Column } from "../../../design-system/Column";
import { Crossfade } from "../../../design-system/Crossfade";
import { ServerChecking, ServerUnreachable } from "../../../design-system/ServerWait";
import { useMessages } from "../../../i18n/context";
import { type AnswerMessages, answerMessages } from "../messages";
import type { AnswerPhase, AnswerStore } from "../store";
import { ClosedRequest } from "./ClosedRequest";
import { UndeliveredAnswer } from "./UndeliveredAnswer";
import { Writing } from "./Writing";

/** Les états qui se partagent un écran : passer de l'un à l'autre ne le remplace pas. */
const SCREENS: Record<AnswerPhase["name"], string> = {
  checking: "attente",
  unreachable: "injoignable",
  waiting: "ecrire",
  delivering: "ecrire",
  delivered: "ecrire",
  undelivered: "reessayer",
  closed: "fin",
  unsafe: "fin",
  damaged: "fin",
};

function titleFor(phase: AnswerPhase, t: AnswerMessages): string | null {
  switch (phase.name) {
    case "checking":
      return null;
    case "unreachable":
      return t.unreachable.lead;
    case "waiting":
    case "delivering":
    case "delivered":
      return t.writing.lead;
    case "undelivered":
      return t.undelivered.lead;
    default:
      return t.end(phase).lead;
  }
}

export interface AnswerPageProps {
  store: AnswerStore;
  /** De quoi écrire le secret et le déposer. `onSealed` : on l'a vu se chiffrer, l'écran peut changer. */
  composer: (onSealed: () => void) => ReactNode;
  /** La réponse est partie : le suivi du secret prend la suite. */
  onSent: () => void;
}

/** Écran de la personne à qui l'on demande un secret : savoir qui demande, puis répondre. */
export function AnswerPage({ store, composer, onSent }: AnswerPageProps) {
  const { phase } = useStore(store);
  const t = useMessages(answerMessages);
  const announce = useAnnounce(phase.name !== "checking");
  useDocumentTitle(titleFor(phase, t)?.replace(/\.$/, "") ?? null);
  useReturn(useCallback(() => void store.comeBack(), [store]));
  // Le secret est déposé, mais seule cette page sait encore à qui le donner.
  useLeaveWarning(phase.name === "undelivered");

  const [sealed, setSealed] = useState(false);
  const sent = phase.name === "delivered" && sealed;
  useEffect(() => {
    if (sent) onSent();
  }, [sent, onSent]);

  return (
    <Column>
      <Crossfade id={phase.name === "checking" && phase.slow ? "longue-attente" : SCREENS[phase.name]}>
        <Screen store={store} phase={phase} announce={announce} composer={composer(() => setSealed(true))} />
      </Crossfade>
    </Column>
  );
}

function Screen({ store, phase, announce, composer }: { store: AnswerStore; phase: AnswerPhase; announce: boolean; composer: ReactNode }) {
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
    case "delivered":
      return <Writing composer={composer} announce={announce} />;
    case "undelivered":
      return <UndeliveredAnswer store={store} phase={phase} />;
    default:
      return <ClosedRequest phase={phase} announce={announce} />;
  }
}
