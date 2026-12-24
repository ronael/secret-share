import { type Ref, useId, useRef, useState } from "react";
import { Button } from "../../../design-system/Button";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { Crossfade } from "../../../design-system/Crossfade";
import { EndPanel } from "../../../design-system/EndPanel";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { Panel, PanelBody, PanelHeader } from "../../../design-system/Panel";
import { SealBadge } from "../../../design-system/SealBadge";
import { Slab } from "../../../design-system/Slab";
import { Swap } from "../../../design-system/Swap";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";
import { TrialWindow } from "./TrialWindow";

/** Deux personnes qui ont le même lien : celle qu'on attendait, et une autre. */
const VISITORS = ["recipient", "stranger"] as const;
type Visitor = (typeof VISITORS)[number];

/** Ce que voit l'une d'elles : le pli fermé, le secret, ou un lien déjà utilisé. */
type Sight = "sealed" | "read" | "late";

const SIGHT_ICONS = { read: "check", late: "close" } as const satisfies Record<Exclude<Sight, "sealed">, IconName>;

/** Ce que voit la personne qui reçoit le lien, et ce que voit celle qui arrive après : à essayer sur place. */
export function RecipientSection() {
  const { received } = useMessages(landingMessages);
  return (
    <section aria-labelledby="destinataire-titre" className="gutter mx-auto w-full max-w-[76rem] pt-8 pb-24 lg:pt-12 lg:pb-32">
      <Reveal>
        <Heading id="destinataire-titre" level={2} size="heading" lead={received.lead} soft={received.soft} className="max-w-[44rem]" />
        <p className="mt-6 max-w-[36rem] text-lead text-muted-foreground">{received.body}</p>
      </Reveal>
      <Reveal delay={0.1} className="mt-10 lg:mt-14">
        <OneReadTrial />
      </Reveal>
    </section>
  );
}

/** Le même lien, ouvert à deux endroits. La première personne lit ; l'autre arrive trop tard, et le sait. */
function OneReadTrial() {
  const { trial } = useMessages(landingMessages).received;
  const [reader, setReader] = useState<Visitor | null>(null);
  const [late, setLate] = useState(false);
  const sight = (visitor: Visitor): Sight => {
    if (visitor === reader) return "read";
    return late ? "late" : "sealed";
  };
  const open = (visitor: Visitor) => {
    if (reader === null) setReader(visitor);
    else setLate(true);
  };
  const first = useRef<HTMLButtonElement>(null);
  const moment = late ? "both" : "one";
  const story = reader === null ? trial.start : trial.stories[reader][moment];

  return (
    <TrialWindow className="bg-card shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5 md:grid-cols-2">
        {VISITORS.map((visitor) => (
          <Visit
            key={visitor}
            action={visitor === VISITORS[0] ? first : null}
            name={trial.visitors[visitor]}
            sight={sight(visitor)}
            onOpen={() => open(visitor)}
          />
        ))}
      </div>
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 px-3.5 pt-3 pb-2.5">
        <div
          role="status"
          // La consigne de départ ne s'annonce pas : ni à l'arrivée sur la page, ni quand elle change de langue.
          aria-live={reader === null ? "off" : undefined}
          className={cn(
            "min-w-0 flex-1 basis-64 text-[0.9375rem] text-pretty transition-colors duration-300 max-sm:min-h-[4.25rem]",
            reader === null && "text-muted-foreground",
          )}
        >
          <Crossfade id={story}>
            <p>{story}</p>
          </Crossfade>
        </div>
        <div inert={reader === null} className={cn("-mx-3 transition-opacity duration-300 ease-out", reader === null && "opacity-0")}>
          <Button
            variant="ghost"
            size="sm"
            icon="retry"
            onClick={() => {
              setReader(null);
              setLate(false);
              // Ce bouton s'efface : le focus revient au premier des deux liens.
              first.current?.focus();
            }}
          >
            {trial.restart}
          </Button>
        </div>
      </div>
    </TrialWindow>
  );
}

/** La page de l'une des deux personnes, telle que le site la montre. */
function Visit({ action, name, sight, onOpen }: { action: Ref<HTMLButtonElement>; name: string; sight: Sight; onOpen: () => void }) {
  const { demo, received } = useMessages(landingMessages);
  const { trial } = received;
  const nameId = useId();
  // Gardé après « Recommencer » : le libellé ne change pas pendant qu'il s'efface.
  const [outcome, setOutcome] = useState<Exclude<Sight, "sealed">>("read");
  if (sight !== "sealed" && sight !== outcome) setOutcome(sight);

  return (
    <section aria-labelledby={nameId} className="rounded-[22px] bg-background/70 p-1.5 shadow-[inset_0_0_0_1px_var(--border)]">
      <h3 id={nameId} className="px-2.5 pt-1.5 pb-2.5 text-[0.8125rem] text-muted-foreground">
        {name}
      </h3>
      <Slab variant="inset">
        <Crossfade id={sight}>
          {sight === "late" ? (
            <EndPanel body={trial.late} />
          ) : (
            <Panel>
              <PanelHeader icon={sight === "read" ? "unlock" : "lock"} label={sight === "read" ? trial.decrypted : trial.sealed} />
              <PanelBody noise={sight === "read" ? null : "calm"}>
                <div className="relative grid place-items-center px-5 pt-2 pb-8 text-center">
                  {sight === "read" ? (
                    <p className="font-mono text-lg text-ink-foreground sm:text-xl">
                      <CipherText text={demo.sample} mode="decipher" />
                    </p>
                  ) : (
                    <SealBadge opening={false} />
                  )}
                </div>
              </PanelBody>
            </Panel>
          )}
        </Crossfade>
      </Slab>
      <Button
        ref={action}
        variant={sight === "sealed" ? "primary" : "ghost"}
        size="lg"
        aria-describedby={nameId}
        aria-disabled={sight !== "sealed" || undefined}
        onClick={() => {
          if (sight === "sealed") onOpen();
        }}
        className={cn("mt-1.5 w-full", sight !== "sealed" && "pointer-events-none")}
      >
        <Swap
          showAlt={sight !== "sealed"}
          main={
            <>
              <Icon name="unlock" className="size-5" />
              {trial.open}
            </>
          }
          alt={
            <>
              <Icon name={SIGHT_ICONS[outcome]} className="size-5" />
              {trial.outcomes[outcome]}
            </>
          }
        />
      </Button>
    </section>
  );
}
