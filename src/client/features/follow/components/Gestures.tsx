import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button } from "../../../design-system/Button";
import { CopyButton } from "../../../design-system/CopyButton";
import { Crossfade } from "../../../design-system/Crossfade";
import { Icon } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { followMessages } from "../messages";
import type { FollowStore, Waiting } from "../store";

interface GestureProps {
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  body: string;
  /** Pourquoi le geste n'a pas abouti : prend la place du texte, et s'annonce aussitôt. */
  error?: string | null;
  /** Le ou les boutons. */
  children: ReactNode;
}

/** Un geste possible : ce qu'il fait à gauche, son bouton à droite ; l'un sous l'autre sur un téléphone. */
function Gesture({ title, titleRef, body, error = null, children }: GestureProps) {
  return (
    <div className="flex flex-col gap-4 py-5 text-[0.9375rem] sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="min-w-0 [text-wrap:pretty]">
        <h2 ref={titleRef} tabIndex={titleRef === undefined ? undefined : -1} className="font-medium text-foreground outline-none">
          {title}
        </h2>
        {error === null ? (
          <p className="mt-1 text-muted-foreground">{body}</p>
        ) : (
          <p role="alert" className="mt-1 flex items-start gap-2 text-danger-text">
            <Icon name="alert" className="mt-0.5 size-[1.125rem]" />
            {error}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2 max-sm:*:grow">{children}</div>
    </div>
  );
}

/** Garder de quoi revenir voir : le lien de suivi, qui n'ouvre pas le secret. */
export function KeepLink({ link }: { link: string }) {
  const t = useMessages(followMessages).keepLink;
  const [refused, setRefused] = useState(false);
  return (
    <Gesture title={t.title} body={t.body} error={refused ? t.copyRefused : null}>
      <CopyButton
        value={() => link}
        label={t.copy}
        copiedLabel={t.copied}
        copiedAnnouncement={t.copiedAnnouncement}
        onCopied={() => setRefused(false)}
        onRefused={() => setRefused(true)}
        variant="secondary"
        size="md"
      />
    </Gesture>
  );
}

/** Reprendre le secret tant que personne ne l'a ouvert. La page demande de confirmer sur place. */
export function Withdraw({ store, phase }: { store: FollowStore; phase: Waiting }) {
  const messages = useMessages(followMessages);
  const t = messages.withdraw;
  const confirming = phase.confirmingSince !== null;
  const erasing = phase.asking === "withdraw";
  const failure = phase.failure?.question === "withdraw" ? messages.problem(phase.failure.problem) : null;

  // Le bouton pressé disparaît : le focus suit, sur la question, puis sur le bouton de départ si on renonce.
  const question = useRef<HTMLHeadingElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const shown = useRef(confirming);
  useEffect(() => {
    if (shown.current === confirming) return;
    shown.current = confirming;
    (confirming ? question : start).current?.focus({ preventScroll: true });
  }, [confirming]);

  return (
    <AutoHeight>
      <Crossfade id={confirming ? "confirmer" : "proposer"}>
        {confirming ? (
          <Gesture title={t.confirmTitle} titleRef={question} body={t.confirmBody} error={failure}>
            <Button variant="ghost" onClick={() => store.keep()} disabled={erasing}>
              {t.keep}
            </Button>
            <Button onClick={() => void store.withdraw()} busy={erasing} busyLabel={t.busy}>
              {t.confirm}
            </Button>
          </Gesture>
        ) : (
          <Gesture title={t.title} body={t.body}>
            <Button ref={start} variant="secondary" icon="trash" onClick={() => store.askToWithdraw()}>
              {t.action}
            </Button>
          </Gesture>
        )}
      </Crossfade>
    </AutoHeight>
  );
}
