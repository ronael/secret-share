import { useCallback, useEffect, useRef } from "react";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { Crossfade } from "../../../design-system/Crossfade";
import { ServerChecking, ServerUnreachable } from "../../../design-system/ServerWait";
import { useMessages } from "../../../i18n/context";
import { type FollowMessages, followMessages } from "../messages";
import type { FollowPhase, FollowStore } from "../store";
import { SecretStatus } from "./SecretStatus";

/** Les états qui se partagent un écran : passer de l'un à l'autre ne le remplace pas. */
const SCREENS: Record<FollowPhase["name"], string> = {
  checking: "attente",
  unreachable: "injoignable",
  waiting: "suivi",
  gone: "suivi",
  damaged: "suivi",
};

/** Le titre de l'onglet : à qui en garde plusieurs ouverts, il dit déjà où en est chaque secret. */
function tabTitle(phase: FollowPhase, t: FollowMessages): string | null {
  switch (phase.name) {
    case "checking":
      return null;
    case "unreachable":
      return t.unreachable.lead;
    case "waiting":
      return t.waiting.lead;
    default:
      return t.end(phase).lead;
  }
}

/** Écran de suivi : où en est le secret qu'on a envoyé, et de quoi le reprendre. `link` : le lien de suivi lui-même. */
export function FollowPage({ store, link }: { store: FollowStore; link: string }) {
  const { phase } = useStore(store);
  const t = useMessages(followMessages);
  useReturn(useCallback(() => void store.comeBack(), [store]));
  useDocumentTitle(tabTitle(phase, t)?.replace(/\.$/, "") ?? null);

  // La première réponse du serveur ne prend pas le focus ; les suivantes, si.
  const answered = useRef(false);
  const announce = answered.current;
  const checking = phase.name === "checking";
  useEffect(() => {
    if (!checking) answered.current = true;
  }, [checking]);

  return (
    <div className="gutter mx-auto w-full max-w-[42rem] pt-8 pb-24 sm:pt-[clamp(1.5rem,9svh,5rem)]">
      <Crossfade id={phase.name === "checking" && phase.slow ? "longue-attente" : SCREENS[phase.name]}>
        <Screen store={store} phase={phase} link={link} announce={announce} />
      </Crossfade>
    </div>
  );
}

function Screen({ store, phase, link, announce }: { store: FollowStore; phase: FollowPhase; link: string; announce: boolean }) {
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
          onRetry={() => void store.check()}
        />
      );
    default:
      return <SecretStatus store={store} phase={phase} link={link} announce={announce} />;
  }
}
