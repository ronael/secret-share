import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { ButtonLink } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { type EndPhase, openMessages } from "../messages";

const GONE_ICONS = {
  opened: "unlock",
  expired: "clock",
  attempts: "trash",
  unreceived: "clock",
  unknown: "link",
} as const satisfies Record<Extract<EndPhase, { name: "gone" }>["reason"], IconName>;

function iconFor(phase: EndPhase): IconName {
  if (phase.name === "gone") return GONE_ICONS[phase.reason];
  return phase.name === "corrupt" ? "alert" : "link";
}

/** Plus rien à ouvrir : dire pourquoi, et quoi faire. */
export function EndView({ phase, focusOnMount }: { phase: EndPhase; focusOnMount: boolean }) {
  const t = useMessages(openMessages);
  const copy = t.end(phase);
  return (
    <section aria-labelledby="fin-titre">
      <span className="grid size-12 place-items-center rounded-full bg-raised text-muted-foreground shadow-raised">
        <Icon name={iconFor(phase)} />
      </span>
      <Heading id="fin-titre" lead={copy.lead} soft={copy.soft} focusOnMount={focusOnMount} className="mt-8" />
      <p className="mt-6 max-w-[34rem] text-lead text-muted-foreground">{copy.body}</p>
      <ButtonLink href={projectConfig.paths.open} {...IN_PLACE} variant="secondary" iconEnd="arrow-right" className="mt-10">
        {t.discover}
      </ButtonLink>
    </section>
  );
}
