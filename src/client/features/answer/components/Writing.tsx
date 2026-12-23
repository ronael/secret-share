import type { ReactNode } from "react";
import { Disclosure } from "../../../design-system/Disclosure";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { answerMessages } from "../messages";
import { type AnswerState, type AnswerStore, isClaimable } from "../store";
import { OwnRequest } from "./OwnRequest";

export interface WritingProps {
  store: AnswerStore;
  state: AnswerState;
  composer: ReactNode;
  announce: boolean;
}

/** Répondre : d'abord se demander qui demande, puis écrire. Tout en bas, de quoi revenir pour qui a fait la demande. */
export function Writing({ store, state, composer, announce }: WritingProps) {
  const t = useMessages(answerMessages);
  return (
    <section aria-labelledby="reponse-titre">
      <Heading id="reponse-titre" lead={t.writing.lead} soft={t.writing.soft} focusOnMount={announce} />
      <div className="mt-6 flex gap-3.5 sm:mt-8">
        <Icon name="shield" className="mt-0.5 text-foreground" />
        <div className="min-w-0 text-[0.9375rem] [text-wrap:pretty]">
          <h2 className="font-medium">{t.caution.title}</h2>
          <p className="mt-1 text-muted-foreground">{t.caution.body}</p>
        </div>
      </div>
      <div className="mt-6 sm:mt-8">{composer}</div>
      {isClaimable(state) ? (
        <div className="pt-8 sm:pt-10">
          <Disclosure question={t.own.waiting.question}>
            <div className="pt-3 pb-1">
              <OwnRequest store={store} state={state} body={t.own.waiting.body} />
            </div>
          </Disclosure>
        </div>
      ) : null}
    </section>
  );
}
