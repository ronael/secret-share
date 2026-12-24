import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { AutoHeight } from "../../../design-system/AutoHeight";
import { ButtonLink, type ButtonLinkProps } from "../../../design-system/Button";
import { Caution } from "../../../design-system/Caution";
import { Collapse } from "../../../design-system/Collapse";
import { Crossfade } from "../../../design-system/Crossfade";
import { EndPanel } from "../../../design-system/EndPanel";
import { EraseGesture } from "../../../design-system/Gesture";
import { Slab } from "../../../design-system/Slab";
import { StepHeading } from "../../../design-system/StepHeading";
import { useLocale, useMessages } from "../../../i18n/context";
import { type AskMessages, askMessages } from "../messages";
import type { AskEnd, AskState, AskStore, Start, Waiting } from "../store";
import { StartCard } from "./StartCard";
import { WaitingCard } from "./WaitingCard";

type RequestPhase = Start | Waiting | AskEnd;

export function headingFor(phase: RequestPhase, fresh: boolean, t: AskMessages): { step: string; quiet?: true; lead: string; soft: string } {
  switch (phase.name) {
    case "start":
      return { step: "start", lead: t.start.lead, soft: t.start.soft };
    case "waiting":
      return fresh ? { step: "ready", ...t.ready } : { step: "waiting", quiet: true, ...t.waiting };
    default: {
      const { lead, soft } = t.end(phase);
      return { step: phase.name === "gone" ? phase.reason : phase.name, lead, soft };
    }
  }
}

export interface RequestScreenProps {
  store: AskStore;
  phase: RequestPhase;
  /** La demande vient d'être créée sur cette page. */
  fresh: boolean;
  /** On est venu par son lien privé, que quelqu'un d'autre a peut-être donné. */
  byPrivateLink: boolean;
  /** On a de quoi revenir sans cet onglet. */
  kept: boolean;
  adding: AskState["adding"];
  /** Prendre le focus : un lecteur d'écran annonce alors le nouvel état. */
  announce: boolean;
}

/** Une demande, de sa création à sa fin : la même carte dit d'abord ce qui va se passer, puis porte le lien. */
export function RequestScreen({ store, phase, fresh, byPrivateLink, kept, adding, announce }: RequestScreenProps) {
  const t = useMessages(askMessages);
  const live = phase.name === "start" || phase.name === "waiting";
  const card = live ? "demande" : "fin";
  return (
    <section aria-labelledby="demande-titre">
      <StepHeading {...headingFor(phase, fresh, t)} id="demande-titre" focusOnMount={announce} />
      <Collapse open={byPrivateLink && phase.name === "waiting"}>
        <Caution {...t.given} action={<NewRequest />} className="pt-6 sm:pt-8" />
      </Collapse>
      <div className="mt-8 sm:mt-10">
        {/* De la création à l'attente, la carte suit elle-même sa hauteur : deux mouvements l'un sur l'autre couperaient son ombre. */}
        <AutoHeight step={card}>
          <Crossfade id={card}>
            {live ? (
              <div className="rounded-card bg-card shadow-card">
                <AutoHeight>
                  <Crossfade id={phase.name}>
                    {phase.name === "start" ? (
                      <StartCard store={store} phase={phase} />
                    ) : (
                      <WaitingCard store={store} phase={phase} kept={kept} adding={adding} />
                    )}
                  </Crossfade>
                </AutoHeight>
              </div>
            ) : (
              <Ended phase={phase} />
            )}
          </Crossfade>
        </AutoHeight>
      </div>
      <Collapse open={phase.name === "waiting"}>{phase.name === "waiting" ? <Cancel store={store} phase={phase} /> : null}</Collapse>
    </section>
  );
}

function Cancel({ store, phase }: { store: AskStore; phase: Waiting }) {
  const t = useMessages(askMessages);
  return (
    <div className="mt-6 border-y border-border sm:mt-8">
      <EraseGesture
        texts={t.cancel}
        confirming={phase.confirmingSince !== null}
        erasing={phase.asking === "erase"}
        error={phase.failure?.question === "erase" ? t.problem(phase.failure.problem) : null}
        onAsk={() => store.askToCancel()}
        onKeep={() => store.keep()}
        onErase={() => void store.cancel()}
      />
    </div>
  );
}

/** Mène à une demande à soi, à créer. */
function NewRequest(look: Pick<ButtonLinkProps, "size">) {
  const locale = useLocale();
  const { another } = useMessages(askMessages);
  return (
    <ButtonLink href={projectConfig.pages.request[locale].path} {...IN_PLACE} variant="secondary" iconEnd="arrow-right" className="max-sm:w-full" {...look}>
      {another}
    </ButtonLink>
  );
}

/** Il n'y a plus de réponse à attendre : pourquoi, et de quoi recommencer. */
function Ended({ phase }: { phase: AskEnd }) {
  const t = useMessages(askMessages);
  return (
    <>
      <Slab>
        <EndPanel body={t.end(phase).body} />
      </Slab>
      {/* La marge du bas laisse voir le contour du bouton pendant que la hauteur s'ajuste. */}
      <div className="mt-6 pb-1">
        <NewRequest size="lg" />
      </div>
    </>
  );
}
