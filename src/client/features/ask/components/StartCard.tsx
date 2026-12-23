import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { Button } from "../../../design-system/Button";
import { useMessages } from "../../../i18n/context";
import { askMessages } from "../messages";
import type { AskStore, Start } from "../store";
import { RequestSteps } from "./RequestSteps";

/** Avant de demander : ce que chacun fera, et le bouton. */
export function StartCard({ store, phase }: { store: AskStore; phase: Start }) {
  const t = useMessages(askMessages);
  return (
    <>
      <RequestSteps />
      <ActionBar
        note={t.start.note}
        noteIcon="clock"
        error={phase.problem === null ? null : t.creationProblem(phase.problem)}
        className="border-t border-border p-4 sm:px-5"
      >
        <Button size="lg" onClick={() => void store.create()} busy={phase.creating} busyLabel={t.start.creating} className={BAR_ACTION}>
          {t.start.create}
        </Button>
      </ActionBar>
    </>
  );
}
