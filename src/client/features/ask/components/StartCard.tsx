import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { Button } from "../../../design-system/Button";
import { Icon, type IconName } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { askMessages } from "../messages";
import type { AskStore, Start } from "../store";

/** Dans l'ordre où cela se passe. */
const STEPS = { send: "link", answer: "lock", open: "unlock" } as const satisfies Record<string, IconName>;

/** Avant de demander : ce que chacun fera, et le bouton. */
export function StartCard({ store, phase }: { store: AskStore; phase: Start }) {
  const t = useMessages(askMessages);
  return (
    <>
      <ol className="divide-y divide-border px-4 pt-1 sm:px-5 sm:pt-2">
        {(Object.keys(STEPS) as (keyof typeof STEPS)[]).map((step) => (
          <li key={step} className="flex gap-3.5 py-4">
            <Icon name={STEPS[step]} className="mt-0.5 text-muted-foreground" />
            <div className="min-w-0 text-[0.9375rem] [text-wrap:pretty]">
              <h2 className="font-medium">{t.start.steps[step].title}</h2>
              <p className="mt-1 text-muted-foreground">{t.start.steps[step].text}</p>
            </div>
          </li>
        ))}
      </ol>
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
