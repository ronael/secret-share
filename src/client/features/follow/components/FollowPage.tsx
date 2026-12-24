import { useCallback, useState } from "react";
import { useAnnounce } from "../../../core/use-announce";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { Column } from "../../../design-system/Column";
import { Crossfade } from "../../../design-system/Crossfade";
import { ServerChecking, ServerUnreachable } from "../../../design-system/ServerWait";
import { useMessages } from "../../../i18n/context";
import { type FollowMessages, followMessages } from "../messages";
import type { FollowPhase, FollowStore } from "../store";
import { SecretStatus, waitingHeading } from "./SecretStatus";

/** Les états qui se partagent un écran : passer de l'un à l'autre ne le remplace pas. */
const SCREENS: Record<FollowPhase["name"], string> = {
  checking: "attente",
  unreachable: "injoignable",
  waiting: "suivi",
  gone: "suivi",
  damaged: "suivi",
};

/** Le titre de l'onglet : à qui en garde plusieurs ouverts, il dit déjà où en est chaque secret. */
function tabTitle(phase: FollowPhase, fresh: boolean, t: FollowMessages): string | null {
  switch (phase.name) {
    case "checking":
      return null;
    case "unreachable":
      return t.unreachable.lead;
    case "waiting":
      return waitingHeading(fresh, t).lead;
    default:
      return t.end(phase).lead;
  }
}

export interface FollowPageProps {
  store: FollowStore;
  /** Le lien de suivi lui-même. */
  link: string;
  /** On vient de répondre à une demande, sur cette page : elle le confirme d'abord. */
  sent: boolean;
}

/** Écran de suivi : où en est le secret qu'on a envoyé, et de quoi le reprendre. */
export function FollowPage({ store, link, sent }: FollowPageProps) {
  const { phase } = useStore(store);
  const t = useMessages(followMessages);
  // Dès qu'on revient ou qu'on redemande, c'est qu'on veut savoir si le secret est ouvert.
  const [fresh, setFresh] = useState(sent);
  useReturn(
    useCallback(() => {
      setFresh(false);
      void store.comeBack();
    }, [store]),
  );
  const check = () => {
    setFresh(false);
    return store.check();
  };
  useDocumentTitle(tabTitle(phase, fresh, t)?.replace(/\.$/, "") ?? null);
  const announce = useAnnounce(phase.name !== "checking" || phase.slow, sent);

  return (
    <Column>
      <Crossfade id={phase.name === "checking" && phase.slow ? "longue-attente" : SCREENS[phase.name]}>
        <Screen store={store} phase={phase} link={link} fresh={fresh} onCheck={check} announce={announce} />
      </Crossfade>
    </Column>
  );
}

interface ScreenProps {
  store: FollowStore;
  phase: FollowPhase;
  link: string;
  fresh: boolean;
  onCheck: () => Promise<boolean>;
  announce: boolean;
}

function Screen({ store, phase, link, fresh, onCheck, announce }: ScreenProps) {
  const t = useMessages(followMessages);
  switch (phase.name) {
    case "checking":
      return phase.slow ? <ServerChecking label={t.checking} /> : null;
    case "unreachable":
      return (
        <ServerUnreachable
          id="suivi-titre"
          {...t.unreachable}
          problem={t.problem(phase.problem)}
          checking={t.checking}
          busy={phase.asking}
          announce={announce}
          onRetry={() => void onCheck()}
        />
      );
    default:
      return <SecretStatus store={store} phase={phase} link={link} fresh={fresh} onCheck={onCheck} announce={announce} />;
  }
}
