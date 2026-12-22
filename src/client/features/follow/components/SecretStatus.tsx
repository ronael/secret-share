import { useEffect, useState } from "react";
import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { Button, ButtonLink } from "../../../design-system/Button";
import { Crossfade } from "../../../design-system/Crossfade";
import { DrawnCheck } from "../../../design-system/DrawnCheck";
import { EndPanel } from "../../../design-system/EndPanel";
import { Icon } from "../../../design-system/Icon";
import { Panel, PanelBody, PanelDeadline, PanelHeader } from "../../../design-system/Panel";
import { SealBadge } from "../../../design-system/SealBadge";
import { Slab } from "../../../design-system/Slab";
import { StepHeading } from "../../../design-system/StepHeading";
import { Swap } from "../../../design-system/Swap";
import type { SecretInfo } from "../../../../shared/secret-state";
import { useFormat, useMessages } from "../../../i18n/context";
import { type FollowEnd, followMessages } from "../messages";
import type { FollowStore, Waiting } from "../store";
import { KeepLink, Withdraw } from "./Gestures";

export interface SecretStatusProps {
  store: FollowStore;
  phase: Waiting | FollowEnd;
  link: string;
  /** Prendre le focus : un lecteur d'écran annonce alors le nouvel état. */
  announce: boolean;
}

/** Où en est le secret : le même pli que voit le destinataire, fermé tant que personne ne l'a ouvert, puis vide. */
export function SecretStatus({ store, phase, link, announce }: SecretStatusProps) {
  const t = useMessages(followMessages);
  const waiting = phase.name === "waiting";
  const { lead, soft } = waiting ? t.waiting : t.end(phase);
  return (
    <section aria-labelledby="suivi-titre">
      <StepHeading step={phase.name === "gone" ? phase.reason : phase.name} id="suivi-titre" lead={lead} soft={soft} focusOnMount={announce} />

      <Slab className="mt-8 sm:mt-10">
        <AutoHeight>
          <Crossfade id={waiting ? "ferme" : "vide"}>{waiting ? <Sealed info={phase.info} /> : <EndPanel body={t.end(phase).body} />}</Crossfade>
        </AutoHeight>
      </Slab>

      <AutoHeight>
        <Crossfade id={waiting ? "suivi" : "fin"}>
          {waiting ? (
            <>
              <CheckBar store={store} phase={phase} />
              <div className="mt-8 divide-y divide-border border-y border-border sm:mt-10">
                <KeepLink link={link} />
                <Withdraw store={store} phase={phase} />
              </div>
            </>
          ) : (
            // La marge du bas laisse voir le contour du bouton pendant que la hauteur s'ajuste.
            <div className="mt-6 pb-1">
              <ButtonLink href={projectConfig.paths.create} {...IN_PLACE} variant="secondary" size="lg" iconEnd="arrow-right" className="max-sm:w-full">
                {t.another}
              </ButtonLink>
            </div>
          )}
        </Crossfade>
      </AutoHeight>
    </section>
  );
}

/** Le pli fermé, tel que le destinataire le recevra. */
function Sealed({ info }: { info: SecretInfo }) {
  const t = useMessages(followMessages).waiting;
  const format = useFormat();
  return (
    <Panel>
      <PanelHeader icon="lock" label={t.label(info)}>
        <PanelDeadline deadline={{ long: t.expires(format.deadline(info.expiresAt)), short: t.expires(format.shortDeadline(info.expiresAt)) }} />
      </PanelHeader>
      <PanelBody noise="calm">
        <div className="relative grid place-items-center pt-2 pb-5">
          <SealBadge opening={false} />
        </div>
      </PanelBody>
    </Panel>
  );
}

/** De quand date ce qui est affiché, et de quoi redemander. */
function CheckBar({ store, phase }: { store: FollowStore; phase: Waiting }) {
  const t = useMessages(followMessages);
  const format = useFormat();
  const when = format.deadline(phase.checkedAt);
  const failure = phase.failure?.question === "check" ? `${t.problem(phase.failure.problem)} ${t.waiting.lastChecked(when)}` : null;

  // Rien n'a changé : le bouton le dit un instant, sinon on croirait qu'il n'a rien fait.
  const [still, setStill] = useState(false);
  useEffect(() => {
    if (!still) return;
    const timer = setTimeout(() => setStill(false), 2500);
    return () => clearTimeout(timer);
  }, [still]);

  async function checkAgain() {
    setStill(false);
    const answer = await store.check();
    setStill(answer?.state === "sealed");
  }

  return (
    <ActionBar note={t.waiting.checked(when)} noteIcon="clock" error={failure} className="mt-5 sm:mt-6 sm:min-h-16" noteClassName="max-sm:min-h-5">
      <Button
        variant="secondary"
        size="lg"
        onClick={() => void checkAgain()}
        disabled={phase.asking === "withdraw"}
        busy={phase.asking === "check"}
        busyLabel={t.checking}
        className={BAR_ACTION}
      >
        <Swap
          showAlt={still}
          main={
            <>
              <Icon name="retry" className="size-5" />
              {t.waiting.again}
            </>
          }
          alt={
            <>
              <DrawnCheck drawn={still} className="size-5" />
              {t.waiting.still}
            </>
          }
        />
      </Button>
      {/* Hors du bouton : l'annonce ne se mêle pas à son nom. */}
      <span aria-live="polite" className="sr-only">
        {still ? t.waiting.still : ""}
      </span>
    </ActionBar>
  );
}
