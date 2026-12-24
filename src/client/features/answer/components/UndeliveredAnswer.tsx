import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { Button } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { Panel, PanelBody, PanelHeader } from "../../../design-system/Panel";
import { SealBadge } from "../../../design-system/SealBadge";
import { Slab } from "../../../design-system/Slab";
import { useMessages } from "../../../i18n/context";
import { answerMessages } from "../messages";
import type { AnswerStore, Undelivered } from "../store";

/** Le secret est chiffré et déposé, mais le serveur n'a pas confirmé avoir reçu la réponse. */
export function UndeliveredAnswer({ store, phase }: { store: AnswerStore; phase: Undelivered }) {
  const t = useMessages(answerMessages).undelivered;
  const problem = t.problem(phase.problem);
  return (
    <section aria-labelledby="reponse-titre">
      <Heading id="reponse-titre" lead={t.lead} soft={t.soft} focusOnMount />
      <Slab className="mt-8 sm:mt-10">
        <Panel>
          <PanelHeader icon="lock" label={t.label} />
          <PanelBody noise={phase.trying ? "busy" : "calm"}>
            <div className="relative grid place-items-center pt-2 pb-5">
              <SealBadge opening={false} />
            </div>
          </PanelBody>
        </Panel>
      </Slab>
      {/* Pendant un nouvel essai, la phrase reste, sans plus alerter ; s'il échoue aussi, elle s'annonce de nouveau. */}
      <ActionBar note={problem} noteIcon="alert" error={phase.trying ? null : problem} className="mt-5 sm:mt-6 sm:min-h-16">
        <Button size="lg" icon="retry" onClick={() => void store.retry()} busy={phase.trying} busyLabel={t.retrying} className={BAR_ACTION}>
          {t.retry}
        </Button>
      </ActionBar>
    </section>
  );
}
