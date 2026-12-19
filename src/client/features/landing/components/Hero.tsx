import { m } from "motion/react";
import { type ReactNode, useMemo, useRef } from "react";
import { projectConfig } from "../../../../project/config/index";
import { Button, ButtonLink } from "../../../design-system/Button";
import { cn } from "../../../design-system/cn";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { demoPulse, type Pulse } from "../pulse";
import type { DemoStore } from "../store";
import { CipherField } from "./CipherField";
import { DemoWindow } from "./DemoWindow";

const FACTS: readonly { icon: IconName; label: string }[] = [
  { icon: "github", label: "Code ouvert" },
  { icon: "server", label: "Stocké en Europe" },
  { icon: "eye-off", label: "Aucun traceur" },
];

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 16, filter: "blur(8px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: UNFILTERED },
  transition: { duration: 0.8, delay, ease: EASE_OUT },
});

/**
 * Ce que le haut de page met à portée de main : le vrai formulaire quand la
 * création est ouverte, sinon l'essai local, qui ne transmet rien.
 */
export type HeroStart = { kind: "tool"; tool: ReactNode; pulse: Pulse } | { kind: "demo"; demo: DemoStore };

const TITLE = <Heading level={1} size="display" lead="Un lien, une lecture." soft="Le serveur, lui, ne lit rien." />;
const LEAD = "Mots de passe, clés, fichiers : chiffrés dans votre navigateur, lisibles une seule fois, puis effacés.";

function Facts({ className }: { className?: string }) {
  return (
    <ul className={className}>
      {FACTS.map((fact) => (
        <li key={fact.label} className="flex items-center gap-2">
          <Icon name={fact.icon} className="size-4" />
          {fact.label}
        </li>
      ))}
    </ul>
  );
}

/** La colonne du titre est un conteneur : la taille du titre s'y plafonne (voir text-display). */
const TITLE_FIT = "@container [--display-cap:17.5cqi]";

/** La zone de fond : le bruit s'éclaire autour de la colonne de droite. */
const FIELD_MASK =
  "-z-10 [mask-image:linear-gradient(to_bottom,transparent_44%,#000_66%,#000_88%,transparent)] lg:[mask-image:radial-gradient(ellipse_62%_78%_at_74%_46%,#000_25%,transparent_78%)]";

export function Hero({ start, onLearnMore }: { start: HeroStart; onLearnMore: () => void }) {
  return start.kind === "tool" ? <ToolHero start={start} onLearnMore={onLearnMore} /> : <DemoHero demo={start.demo} onLearnMore={onLearnMore} />;
}

/** Création ouverte : le titre, puis le formulaire tout de suite, sans détour. */
function ToolHero({ start, onLearnMore }: { start: Extract<HeroStart, { kind: "tool" }>; onLearnMore: () => void }) {
  const toolRef = useRef<HTMLDivElement>(null);
  return (
    <section className="relative isolate">
      <CipherField pulse={start.pulse} origin={toolRef} className={FIELD_MASK} />
      {/* Sur téléphone : le titre, le formulaire, puis l'explication. Sur grand écran, le formulaire passe à droite. */}
      <div className="mx-auto grid w-full max-w-[76rem] gap-x-12 gap-y-8 px-5 pt-6 pb-24 sm:px-8 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:grid-rows-[auto_1fr] lg:gap-y-7 lg:pt-16 lg:pb-32 xl:grid-cols-[minmax(0,1fr)_minmax(0,33rem)] xl:gap-x-16">
        {/* Le titre suit la largeur de sa colonne : quatre lignes, jamais six, vers 1024 px. */}
        <m.div {...rise(0.05)} className={cn(TITLE_FIT, "lg:col-start-1 lg:row-start-1 lg:pt-10")}>
          {TITLE}
        </m.div>
        <m.div {...rise(0.18)} ref={toolRef} className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {start.tool}
        </m.div>
        <m.div {...rise(0.26)} className="lg:col-start-1 lg:row-start-2">
          <p className="max-w-[31rem] text-lead text-muted-foreground">{LEAD}</p>
          <Facts className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground lg:mt-10" />
          <Button variant="secondary" size="lg" iconEnd="arrow-down" onClick={onLearnMore} className="mt-8">
            Comment ça marche
          </Button>
        </m.div>
      </div>
    </section>
  );
}

/** Création réservée : l'essai local à droite, et le code source pour installer la sienne. */
function DemoHero({ demo, onLearnMore }: { demo: DemoStore; onLearnMore: () => void }) {
  const demoRef = useRef<HTMLDivElement>(null);
  const pulse = useMemo(() => demoPulse(demo), [demo]);
  const { sourceUrl } = projectConfig;
  const learnMore = (variant: "primary" | "secondary") => (
    <Button variant={variant} size="lg" iconEnd="arrow-down" onClick={onLearnMore}>
      Comment ça marche
    </Button>
  );

  return (
    <section className="relative isolate">
      <CipherField pulse={pulse} origin={demoRef} className={FIELD_MASK} />
      <div className="mx-auto grid w-full max-w-[76rem] items-center gap-14 px-5 pt-10 pb-24 sm:px-8 sm:pt-16 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:pt-20 lg:pb-36">
        <div className={TITLE_FIT}>
          <m.div {...rise(0.05)}>{TITLE}</m.div>
          <m.p {...rise(0.16)} className="mt-7 max-w-[31rem] text-lead text-muted-foreground">
            {LEAD}
          </m.p>
          <m.div {...rise(0.26)} className="mt-9 flex flex-wrap gap-3">
            {sourceUrl === null ? (
              learnMore("primary")
            ) : (
              <>
                <ButtonLink href={sourceUrl} size="lg" icon="github" rel="noopener noreferrer">
                  Voir le code source
                </ButtonLink>
                {learnMore("secondary")}
              </>
            )}
          </m.div>
          <m.div {...rise(0.36)}>
            <Facts className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground" />
          </m.div>
        </div>
        <m.div {...rise(0.3)}>
          <DemoWindow demo={demo} ref={demoRef} />
        </m.div>
      </div>
    </section>
  );
}
