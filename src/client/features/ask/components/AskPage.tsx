import { useCallback, useEffect, useRef } from "react";
import { useAnnounce } from "../../../core/use-announce";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useLeaveWarning } from "../../../core/use-leave-warning";
import { useRepeat } from "../../../core/use-repeat";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { Column } from "../../../design-system/Column";
import { Crossfade } from "../../../design-system/Crossfade";
import { ServerChecking, ServerUnreachable } from "../../../design-system/ServerWait";
import { useMessages } from "../../../i18n/context";
import { askMessages } from "../messages";
import type { Answered, AskPhase, AskStore } from "../store";
import { headingFor, RequestScreen } from "./RequestScreen";

/** Ce que l'écran peut montrer : une fois la réponse arrivée, la page d'ouverture prend la suite. */
type ShownPhase = Exclude<AskPhase, Answered>;

/** Pendant que la page d'ouverture arrive, celle-ci s'efface telle qu'elle était. */
function useShown(phase: AskPhase): ShownPhase {
  const last = useRef<ShownPhase>({ name: "checking", slow: false });
  useEffect(() => {
    if (phase.name !== "answered") last.current = phase;
  }, [phase]);
  return phase.name === "answered" ? last.current : phase;
}

/** Écran de qui demande un secret : créer la demande, l'envoyer, puis attendre la réponse au même endroit. */
export function AskPage({ store }: { store: AskStore }) {
  const state = useStore(store);
  const phase = useShown(state.phase);
  const t = useMessages(askMessages);
  const announce = useAnnounce(phase.name !== "checking");

  const waiting = state.phase.name === "waiting";
  // Sans le lien privé, la réponse serait perdue pour de bon.
  useLeaveWarning(waiting && !state.kept);
  useReturn(useCallback(() => void store.comeBack(), [store]));
  useRepeat(
    waiting,
    useCallback(() => store.refresh(), [store]),
  );

  let title: string | null;
  let screen: string;
  switch (phase.name) {
    case "checking":
      title = null;
      screen = phase.slow ? "longue-attente" : "attente";
      break;
    case "unreachable":
      title = t.unreachable.lead;
      screen = "injoignable";
      break;
    default:
      title = headingFor(phase, state.fresh, t).lead;
      screen = "demande";
  }
  useDocumentTitle(title?.replace(/\.$/, "") ?? null);

  return (
    <Column>
      <Crossfade id={screen}>
        <Screen store={store} phase={phase} fresh={state.fresh} kept={state.kept} announce={announce} />
      </Crossfade>
    </Column>
  );
}

interface ScreenProps {
  store: AskStore;
  phase: ShownPhase;
  fresh: boolean;
  kept: boolean;
  announce: boolean;
}

function Screen({ store, phase, fresh, kept, announce }: ScreenProps) {
  const t = useMessages(askMessages);
  switch (phase.name) {
    case "checking":
      return phase.slow ? <ServerChecking label={t.checking} /> : null;
    case "unreachable":
      return (
        <ServerUnreachable
          id="demande-titre"
          {...t.unreachable}
          problem={t.problem(phase.problem)}
          checking={t.checking}
          busy={phase.asking}
          announce={announce}
          onRetry={() => void store.check()}
        />
      );
    default:
      return <RequestScreen store={store} phase={phase} fresh={fresh} kept={kept} announce={announce} />;
  }
}
