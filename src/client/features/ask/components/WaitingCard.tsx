import { useState } from "react";
import { CheckBar } from "../../../design-system/CheckBar";
import { Detail } from "../../../design-system/Detail";
import { type LinkOutcome, LinkSlab } from "../../../design-system/LinkSlab";
import { Notice } from "../../../design-system/Notice";
import { useFormat, useMessages } from "../../../i18n/context";
import { askMessages } from "../messages";
import type { AskState, AskStore, Waiting } from "../store";
import { WaysBack } from "./WaysBack";

export interface WaitingCardProps {
  store: AskStore;
  phase: Waiting;
  kept: boolean;
  adding: AskState["adding"];
}

/** La demande attend une réponse : le lien à envoyer, de quoi revenir, et de quand date ce qu'on voit. */
export function WaitingCard({ store, phase, kept, adding }: WaitingCardProps) {
  const t = useMessages(askMessages);
  const format = useFormat();
  const [outcome, setOutcome] = useState<LinkOutcome | null>(null);
  const { info, failure } = phase;
  const when = format.deadline(phase.checkedAt);
  return (
    <>
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <LinkSlab
          link={info.link}
          texts={t.link}
          onOutcome={(next) => {
            setOutcome(next);
            // Refusé, le lien est sélectionné : il sera copié à la main.
            store.linkTaken();
          }}
        />
        <Notice message={outcome === "refused" ? t.copyRefused : null} className="pt-3" />
      </div>
      <div className="divide-y divide-border px-4 sm:px-5">
        <WaysBack store={store} info={info} kept={kept} adding={adding} />
        <dl className="divide-y divide-border pb-1">
          <Detail icon="clock" term={t.expires}>
            {format.deadline(info.expiresAt)}
          </Detail>
          <Detail icon="lock" term={t.answers}>
            {t.onlyOne}
          </Detail>
        </dl>
      </div>
      <CheckBar
        note={t.checked(when)}
        error={failure?.question === "check" ? `${t.problem(failure.problem)} ${t.lastChecked(when)}` : null}
        texts={{ again: t.again, still: t.still, checking: t.checking }}
        checking={phase.asking === "check"}
        disabled={phase.asking === "erase"}
        onCheck={() => store.check()}
        className="border-t border-border p-4 sm:px-5"
      />
    </>
  );
}
