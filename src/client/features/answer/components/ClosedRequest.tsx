import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { ButtonLink } from "../../../design-system/Button";
import { EndPanel } from "../../../design-system/EndPanel";
import { Heading } from "../../../design-system/Heading";
import { Slab } from "../../../design-system/Slab";
import { useMessages } from "../../../i18n/context";
import { answerMessages } from "../messages";
import type { AnswerEnd } from "../store";

/** On ne peut pas répondre : pourquoi, et quoi faire. */
export function ClosedRequest({ phase, announce }: { phase: AnswerEnd; announce: boolean }) {
  const t = useMessages(answerMessages);
  const { lead, soft, body } = t.end(phase);
  return (
    <section aria-labelledby="reponse-titre">
      <Heading id="reponse-titre" lead={lead} soft={soft} focusOnMount={announce} />
      <Slab className="mt-8 sm:mt-10">
        <EndPanel body={body} />
      </Slab>
      <div className="mt-6">
        <ButtonLink href={projectConfig.paths.open} {...IN_PLACE} variant="secondary" size="lg" iconEnd="arrow-right" className="max-sm:w-full">
          {t.discover}
        </ButtonLink>
      </div>
    </section>
  );
}
