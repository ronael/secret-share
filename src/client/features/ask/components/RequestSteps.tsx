import { Icon, type IconName } from "../../../design-system/Icon";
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
        <li key={step} className="flex gap-3.5 py-4">
          <Icon name={STEPS[step]} className="mt-0.5 text-muted-foreground" />
          <div className="min-w-0 text-[0.9375rem] [text-wrap:pretty]">
            <h2 className="font-medium">{steps[step].title}</h2>
            <p className="mt-1 text-muted-foreground">{steps[step].text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
