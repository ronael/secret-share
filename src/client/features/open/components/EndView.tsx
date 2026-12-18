import { projectConfig } from "../../../../project/config/index";
import { ButtonLink } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { endCopy } from "../messages";
import type { OpenPhase } from "../store";

type EndPhase = Extract<OpenPhase, { name: "gone" | "corrupt" | "invalid-link" }>;

const GONE_ICONS = {
  opened: "unlock",
  expired: "clock",
  attempts: "trash",
  "download-window": "clock",
  unknown: "link",
} as const satisfies Record<Extract<EndPhase, { name: "gone" }>["reason"], IconName>;

function iconFor(phase: EndPhase): IconName {
  if (phase.name === "gone") return GONE_ICONS[phase.reason];
  return phase.name === "corrupt" ? "alert" : "link";
}

/** Plus rien à ouvrir : dire pourquoi, et quoi faire. */
export function EndView({ phase, focusOnMount }: { phase: EndPhase; focusOnMount: boolean }) {
  const copy = endCopy(phase);
  return (
    <section aria-labelledby="fin-titre">
      <span className="grid size-12 place-items-center rounded-full bg-raised text-muted-foreground shadow-raised">
        <Icon name={iconFor(phase)} />
      </span>
      <Heading id="fin-titre" lead={copy.lead} soft={copy.soft} focusOnMount={focusOnMount} className="mt-8" />
      <p className="mt-6 max-w-[34rem] text-lead text-muted-foreground">{copy.body}</p>
      <ButtonLink href={projectConfig.paths.open} variant="secondary" iconEnd="arrow-right" className="mt-10">
        {`Qu'est-ce que ${projectConfig.name.withArticle} ?`}
      </ButtonLink>
    </section>
  );
}
