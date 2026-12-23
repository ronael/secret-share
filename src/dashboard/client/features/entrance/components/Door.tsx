import { useDocumentTitle } from "../../../../../client/core/use-document-title";
import { Button } from "../../../../../client/design-system/Button";
import { cn } from "../../../../../client/design-system/cn";
import { Collapse } from "../../../../../client/design-system/Collapse";
import { Icon } from "../../../../../client/design-system/Icon";
import { StepHeading } from "../../../../../client/design-system/StepHeading";
import { Template } from "../../../../../client/design-system/Template";
import { problemMessages } from "../../../core/problem-messages";
import { useMessages } from "../../../i18n/context";
import { entranceMessages } from "../messages";
import type { DoorStep, EntranceState, EntranceStore } from "../store";

const COMMAND = (
  <code translate="no" className="font-mono text-[0.9em] whitespace-nowrap">
    pnpm passkey
  </code>
);

/** Pourquoi la porte reste fermée. En rouge, sauf quand rien n'a échoué : on a renoncé, ou tout reste à faire. */
function Answer({ creating, problem }: { creating: boolean; problem: EntranceState["problem"] }) {
  const t = useMessages(entranceMessages);
  const explain = useMessages(problemMessages);
  function words(): string {
    if (problem === null) return "";
    if (typeof problem !== "string") return explain(problem);
    return creating && problem === "cancelled" ? t.notCreated : t.refusals[problem];
  }
  const calm = problem === "cancelled" || problem === "no-passkey";
  return (
    <Collapse open={problem !== null}>
      <p role="alert" className={cn("flex max-w-[34rem] items-start gap-2.5 pt-5 text-[0.9375rem]", calm ? "text-muted-foreground" : "text-danger-text")}>
        <Icon name={calm ? "info" : "alert"} className="mt-[0.125rem] size-[1.125rem]" />
        <span>
          <Template text={words()} slots={{ command: COMMAND }} />
        </span>
      </p>
    </Collapse>
  );
}

export interface DoorProps extends Omit<EntranceState, "step"> {
  readonly step: DoorStep;
  readonly store: EntranceStore;
}

/** La porte du tableau : un titre, un bouton, et rien à taper. */
export function Door({ step, busy, problem, store }: DoorProps) {
  const t = useMessages(entranceMessages);
  const creating = step === "creating";
  const { lead, soft } = t.heading[step];
  const showPasskey = () => (creating ? store.create(t.passkeyName) : store.enter());
  useDocumentTitle(lead.replace(/\.$/, ""));
  return (
    <section>
      {/* Quand la porte se referme sur quelqu'un, le titre prend le focus : il dit pourquoi. */}
      <StepHeading step={step} lead={lead} soft={soft} focusOnMount={step === "left" || step === "expired"} />
      <Collapse open={creating}>
        <p className="max-w-[34rem] pt-6 text-lead text-muted-foreground">{t.how}</p>
      </Collapse>
      <Button size="lg" icon="key" className="mt-8" busy={busy} busyLabel={t.waiting} onClick={() => void showPasskey()}>
        {creating ? t.create : t.enter}
      </Button>
      <Answer creating={creating} problem={problem} />
    </section>
  );
}
