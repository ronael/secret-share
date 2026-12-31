import { useCallback } from "react";
import { pageTitle } from "../../../../project/config/index";
import { useAnnounce } from "../../../core/use-announce";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useLast } from "../../../core/use-last";
import { useLeaveWarning } from "../../../core/use-leave-warning";
import { useRepeat } from "../../../core/use-repeat";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { Column } from "../../../design-system/Column";
import { Crossfade } from "../../../design-system/Crossfade";
import { ServerChecking, ServerUnreachable } from "../../../design-system/ServerWait";
import { useLocale, useMessages } from "../../../i18n/context";
import { type AskMessages, askMessages } from "../messages";
import { type Answered, type AskPhase, type AskState, type AskStore, hasWayBack, longestPause } from "../store";
import { headingFor, RequestScreen } from "./RequestScreen";

/** Ce que l'écran peut montrer : une fois la réponse arrivée, la page d'ouverture prend la suite. */
type ShownPhase = Exclude<AskPhase, Answered>;
const isShown = (phase: AskPhase): phase is ShownPhase => phase.name !== "answered";

/** Le titre de l'onglet. La page ne vérifie que tant qu'elle est à l'écran (use-repeat.ts) : cachée, elle n'annonce rien. */
function tabTitle(phase: AskPhase, fresh: boolean, t: AskMessages, startTitle: string): string | null {
  switch (phase.name) {
    case "checking":
      return null;
    case "start":
      return startTitle;
    case "unreachable":
      return t.unreachable.lead;
    case "answered":
      return t.arrived;
    default:
      return headingFor(phase, fresh, t).lead;
  }
}

export interface AskPageProps {
  store: AskStore;
  /** On vient de retrouver sa demande par le lien envoyé : cette page prend la suite d'une autre. */
  follows: boolean;
}

/** Écran de qui demande un secret : créer la demande, l'envoyer, puis attendre la réponse au même endroit. */
export function AskPage({ store, follows }: AskPageProps) {
  const state = useStore(store);
  const phase = useLast(state.phase, isShown, { name: "checking", slow: false });
  const t = useMessages(askMessages);
  const announce = useAnnounce(phase.name !== "checking" || phase.slow, follows);
  const startTitle = pageTitle("request", useLocale());
  useDocumentTitle(tabTitle(state.phase, state.fresh, t, startTitle));

  const waiting = state.phase.name === "waiting";
  const kept = hasWayBack(state);
  // Sans aucun moyen de revenir, la réponse serait perdue pour de bon.
  useLeaveWarning(waiting && !kept);
  useReturn(useCallback(() => void store.comeBack(), [store]));
  useRepeat(
    waiting,
    useCallback(() => store.refresh(), [store]),
    useCallback(() => longestPause(store.get()), [store]),
  );

  return (
    <Column>
      <Crossfade id={screenFor(phase)}>
        <Screen store={store} phase={phase} fresh={state.fresh} byPrivateLink={state.byPrivateLink} kept={kept} adding={state.adding} announce={announce} />
      </Crossfade>
    </Column>
  );
}

/** Les états qui se partagent un écran : passer de l'un à l'autre ne le remplace pas. */
function screenFor(phase: ShownPhase): string {
  if (phase.name === "checking") return phase.slow ? "longue-attente" : "attente";
  return phase.name === "unreachable" ? "injoignable" : "demande";
}

interface ScreenProps {
  store: AskStore;
  phase: ShownPhase;
  fresh: boolean;
  byPrivateLink: boolean;
  kept: boolean;
  adding: AskState["adding"];
  announce: boolean;
}

function Screen({ store, phase, announce, ...rest }: ScreenProps) {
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
      return <RequestScreen store={store} phase={phase} announce={announce} {...rest} />;
  }
}
