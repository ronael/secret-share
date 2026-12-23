import type { IconName } from "../../../design-system/Icon";
import { IconRow } from "../../../design-system/IconRow";
import { useMessages } from "../../../i18n/context";
import { askMessages } from "../messages";

/** Dans l'ordre où cela se passe. */
const STEPS = { send: "link", answer: "lock", open: "unlock" } as const satisfies Record<string, IconName>;

/** Demander un secret, en trois gestes : ce que fait chacun. */
export function RequestSteps() {
  const { steps } = useMessages(askMessages).start;
  return (
    <ol className="divide-y divide-border px-4 pt-1 sm:px-5 sm:pt-2">
      {(Object.keys(STEPS) as (keyof typeof STEPS)[]).map((step) => (
        <IconRow key={step} icon={STEPS[step]} title={steps[step].title} text={steps[step].text} />
      ))}
    </ol>
  );
}
