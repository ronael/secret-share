import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { ButtonLink } from "../../../design-system/Button";
import { EndPanel } from "../../../design-system/EndPanel";
import { Heading } from "../../../design-system/Heading";
import { Slab } from "../../../design-system/Slab";
import { useMessages } from "../../../i18n/context";
import { answerMessages } from "../messages";
import { type AnswerEnd, type AnswerState, type AnswerStore, isClaimable } from "../store";
import { OwnRequest } from "./OwnRequest";

export interface ClosedRequestProps {
  store: AnswerStore;
  state: AnswerState;
  phase: AnswerEnd;
  announce: boolean;
}

/** On ne peut pas répondre : pourquoi, et quoi faire. Si la réponse est là, qui l'a demandée peut l'ouvrir d'ici. */
export function ClosedRequest({ store, state, phase, announce }: ClosedRequestProps) {
  const t = useMessages(answerMessages);
  const own = t.own.answered;
  const { lead, soft, body } = t.end(phase);
  return (
    <section aria-labelledby="reponse-titre">
      <Heading id="reponse-titre" lead={lead} soft={soft} focusOnMount={announce} />
      <Slab className="mt-8 sm:mt-10">
        <EndPanel body={body} />
      </Slab>
      {phase.name === "closed" && phase.reason === "answered" && isClaimable(state) ? (
        <section aria-labelledby="reponse-a-soi" className="mt-6 rounded-card bg-card p-4 shadow-card sm:p-5">
          <h2 id="reponse-a-soi" className="font-medium">
            {own.question}
          </h2>
          <div className="mt-1">
            <OwnRequest store={store} state={state} body={own.body} main />
          </div>
        </section>
      ) : null}
      <div className="mt-6">
        <ButtonLink href={projectConfig.paths.open} {...IN_PLACE} variant="secondary" size="lg" iconEnd="arrow-right" className="max-sm:w-full">
          {t.discover}
        </ButtonLink>
      </div>
    </section>
  );
}
