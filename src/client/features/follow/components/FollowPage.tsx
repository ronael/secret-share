import { useCallback, useEffect, useRef } from "react";
import { useDocumentTitle } from "../../../core/use-document-title";
import { useReturn } from "../../../core/use-return";
import { useStore } from "../../../core/use-store";
import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { Button } from "../../../design-system/Button";
import { Crossfade } from "../../../design-system/Crossfade";
import { Heading } from "../../../design-system/Heading";
import { Spinner } from "../../../design-system/Spinner";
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
  switch (phase.name) {
    case "checking":
      // Une réponse rapide n'a pas besoin d'être annoncée.
      return phase.slow ? <Checking /> : null;
    case "unreachable":
      return <Unreachable store={store} phase={phase} announce={announce} />;
    default:
      return <SecretStatus store={store} phase={phase} link={link} announce={announce} />;
  }
}

function Checking() {
  const t = useMessages(followMessages);
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner />
      {t.checking}
    </p>
  );
}

/** Le serveur n'a jamais répondu : pas de pli à montrer, on ne sait pas s'il est encore fermé. */
function Unreachable({ store, phase, announce }: { store: FollowStore; phase: Extract<FollowPhase, { name: "unreachable" }>; announce: boolean }) {
  const t = useMessages(followMessages);
  return (
    <section aria-labelledby="suivi-titre">
      <Heading id="suivi-titre" lead={t.unreachable.lead} soft={t.unreachable.soft} focusOnMount={announce} />
      <ActionBar note="" error={t.problem(phase.problem)} className="mt-8 sm:mt-10">
        <Button size="lg" icon="retry" onClick={() => void store.check()} busy={phase.asking} busyLabel={t.checking} className={BAR_ACTION}>
          {t.unreachable.retry}
        </Button>
      </ActionBar>
    </section>
  );
}
