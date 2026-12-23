import { useReducedMotion } from "motion/react";
import { useRef } from "react";
import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { ButtonLink } from "../../../design-system/Button";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { useLocale, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";
import { useAlternation } from "./use-alternation";

/** Les deux liens d'une demande : celui qu'on envoie, et celui qu'on garde. */
export const REQUEST_LINKS = { sent: "link", kept: "key" } as const satisfies Record<string, IconName>;

/** Demander un secret au lieu de l'envoyer : le même chiffrement, dans l'autre sens. */
export function AskSection() {
  const locale = useLocale();
  const { ask } = useMessages(landingMessages);
  return (
    <section aria-labelledby="demander-titre" className="gutter mx-auto w-full max-w-[76rem] pt-6 pb-24 lg:pt-8 lg:pb-32">
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-20">
        <Reveal className="lg:order-last">
          <Heading id="demander-titre" level={2} size="heading" lead={ask.lead} soft={ask.soft} />
          <p className="mt-6 max-w-[30rem] text-lead text-muted-foreground">{ask.body}</p>
          <ButtonLink href={projectConfig.pages.request[locale].path} {...IN_PLACE} variant="secondary" size="lg" iconEnd="arrow-right" className="mt-8">
            {ask.action}
          </ButtonLink>
        </Reveal>
        <Reveal delay={0.1}>
          <Relay />
        </Reveal>
      </div>
    </section>
  );
}

/** Le secret se lit chez l'un, puis chez l'autre, jamais entre les deux ; sans animation, on le voit arrivé. */
function Relay() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const arrived = useAlternation(ref) || reduce;
  const { ask } = useMessages(landingMessages);
  return (
    <div ref={ref} className="grid gap-1.5 rounded-window bg-card p-1.5 shadow-card">
      {(Object.keys(REQUEST_LINKS) as (keyof typeof REQUEST_LINKS)[]).map((link) => {
        const { place, name, right } = ask.links[link];
        const readable = (link === "kept") === arrived;
        return (
          <div key={link} className="rounded-[22px] bg-background/70 p-4 shadow-[inset_0_0_0_1px_var(--border)] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[0.8125rem] text-muted-foreground">
              <p>{place}</p>
              <p className="flex items-center gap-1.5">
                <Icon name={REQUEST_LINKS[link]} className="size-4" />
                {name}
              </p>
            </div>
            <p
              aria-hidden="true"
              className={cn(
                "mt-4 truncate rounded-[14px] px-4 py-3.5 font-mono text-[0.9375rem] transition-[background-color,color,box-shadow] duration-500 ease-out",
                readable ? "bg-card text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)]" : "bg-ink text-ink-muted shadow-[inset_0_0_0_1px_var(--ink-border)]",
              )}
            >
              <CipherText text={ask.sample} mode={readable ? "decipher" : "encipher"} />
            </p>
            <p className="mt-4 text-[0.9375rem]">{right}</p>
          </div>
        );
      })}
    </div>
  );
}
