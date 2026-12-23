import { projectConfig } from "../../../../project/config/index";
import type { SecretInfo } from "../../../../shared/secret-state";
import { IN_PLACE } from "../../../core/links";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { ButtonLink } from "../../../design-system/Button";
import { CheckBar } from "../../../design-system/CheckBar";
import { Crossfade } from "../../../design-system/Crossfade";
import { EndPanel } from "../../../design-system/EndPanel";
import { EraseGesture, KeepLinkGesture } from "../../../design-system/Gesture";
import { Panel, PanelBody, PanelDeadline, PanelHeader } from "../../../design-system/Panel";
import { SealBadge } from "../../../design-system/SealBadge";
import { Slab } from "../../../design-system/Slab";
import { StepHeading } from "../../../design-system/StepHeading";
import { useFormat, useMessages } from "../../../i18n/context";
import { followMessages } from "../messages";
import type { FollowEnd, FollowStore, Waiting } from "../store";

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
            <Following store={store} phase={phase} link={link} />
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

/** De quand date ce qui est affiché, puis ce qu'on peut faire du secret tant que personne ne l'a ouvert. */
function Following({ store, phase, link }: { store: FollowStore; phase: Waiting; link: string }) {
  const t = useMessages(followMessages);
  const when = useFormat().deadline(phase.checkedAt);
  const { failure } = phase;
  const problem = failure === null ? null : t.problem(failure.problem);
  return (
    <>
      <CheckBar
        note={t.waiting.checked(when)}
        error={failure?.question === "check" ? `${problem} ${t.waiting.lastChecked(when)}` : null}
        texts={{ again: t.waiting.again, still: t.waiting.still, checking: t.checking }}
        checking={phase.asking === "check"}
        disabled={phase.asking === "erase"}
        onCheck={() => store.check()}
        className="mt-5 sm:mt-6 sm:min-h-16"
      />
      <div className="mt-8 divide-y divide-border border-y border-border sm:mt-10">
        <KeepLinkGesture link={link} texts={t.keepLink} />
        <EraseGesture
          texts={t.withdraw}
          confirming={phase.confirmingSince !== null}
          erasing={phase.asking === "erase"}
          error={failure?.question === "erase" ? problem : null}
          onAsk={() => store.askToWithdraw()}
          onKeep={() => store.keep()}
          onErase={() => void store.withdraw()}
        />
      </div>
    </>
  );
}
