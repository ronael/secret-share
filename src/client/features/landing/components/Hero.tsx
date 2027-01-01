import { m } from "motion/react";
import { type ReactNode, useMemo, useRef } from "react";
import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE, NEW_TAB } from "../../../core/links";
import { Button, ButtonLink } from "../../../design-system/Button";
import { cn } from "../../../design-system/cn";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { EASE_OUT, UNFILTERED } from "../../../design-system/motion";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useLocale, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { demoPulse, type Pulse } from "../pulse";
import type { DemoStore } from "../store";
import { CipherField } from "./CipherField";
import { DemoWindow } from "./DemoWindow";
import { useRestingPlace } from "./use-resting-place";

const FACT_ICONS = { account: "check", source: "github", encrypted: "lock", storage: projectConfig.legal.host === null ? "laptop" : "server" } as const satisfies Record<string, IconName>;
/** Ce qui compte d'abord : n'avoir ni compte ni prix, là où chacun crée ses liens ; sinon, le code pour installer le sien. */
const FACTS = [projectConfig.creation === "public" ? "account" : "source", "encrypted", "storage"] as const;

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 16, filter: "blur(8px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: UNFILTERED },
  transition: { duration: 0.8, delay, ease: EASE_OUT },
});

/**
 * Ce que le haut de page met à portée de main : le vrai formulaire quand la
 * création est ouverte, sinon l'essai local, qui ne transmet rien.
 */
export type HeroStart = { kind: "tool"; tool: ReactNode; pulse: Pulse; onCreate: () => void } | { kind: "demo"; demo: DemoStore };

export function Title() {
  const { hero } = useMessages(landingMessages);
  return <Heading level={1} size="display" lead={hero.lead} soft={hero.soft} />;
}

/** `light` : le voyant du service, à la suite. Sans script, il n'y en a pas. */
export function Facts({ className, light }: { className?: string; light?: ReactNode }) {
  const { facts } = useMessages(landingMessages).hero;
  return (
    <ul className={className}>
      {FACTS.map((fact) => (
        <li key={fact} className="flex items-center gap-2">
          <Icon name={FACT_ICONS[fact]} className="size-4" />
          {facts[fact]}
        </li>
      ))}
      {light === undefined ? null : <li>{light}</li>}
    </ul>
  );
}

/** Quatre cases, en deux colonnes dès qu'un téléphone en a la place : le voyant ne se retrouve pas seul sur sa ligne. */
const FACTS_GRID = "grid items-start gap-x-4 gap-y-2 min-[390px]:grid-cols-[max-content_minmax(0,max-content)] sm:gap-x-8";

/** La colonne du titre est un conteneur : la taille du titre s'y plafonne (voir text-display). */
export const TITLE_FIT = "@container [--display-cap:16.2cqi]";

/**
 * La zone de fond : le bruit s'éclaire autour du formulaire (ou de l'essai) et s'éteint avant
 * les textes. Sur grand écran, c'est la colonne de droite. Sur téléphone, c'est la bande où il
 * est posé : elle se compte depuis le haut, car sous lui la page change de longueur.
 */
const FIELD = "-z-10 lg:[mask-image:radial-gradient(ellipse_48%_76%_at_82%_44%,#000_25%,transparent_80%)]";
const FIELD_MASK = {
  tool: `${FIELD} max-lg:[mask-image:linear-gradient(to_bottom,transparent_13rem,#000_20rem,#000_30rem,transparent_38rem)]`,
  demo: `${FIELD} max-lg:[mask-image:linear-gradient(to_bottom,transparent_33rem,#000_42rem,#000_54rem,transparent_66rem)]`,
} as const;

/**
 * La carte est à mi-hauteur du texte voisin, et remonte dans une fenêtre basse, pour que son bouton reste à l'écran. Sous
 * l'en-tête et la marge de la page (8,5rem), il faut sa hauteur, plus de quoi ouvrir la phrase de passe (2,5rem).
 */
const LEVEL_WITH_TEXT = "lg:mt-[clamp(-2.5rem,calc(100svh-11rem-var(--rest-height)),var(--to-middle))] lg:self-start lg:pt-10";

interface HeroParts {
  onLearnMore: () => void;
  light: ReactNode;
}

export function Hero({ start, ...parts }: { start: HeroStart } & HeroParts) {
  return start.kind === "tool" ? <ToolHero start={start} {...parts} /> : <DemoHero demo={start.demo} {...parts} />;
}

/** Création ouverte : le titre, puis le formulaire tout de suite, sans détour. */
function ToolHero({ start, onLearnMore, light }: { start: Extract<HeroStart, { kind: "tool" }> } & HeroParts) {
  const toolRef = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  useRestingPlace(side);
  const locale = useLocale();
  const { hero } = useMessages(landingMessages);
  return (
    <section className="relative isolate">
      <CipherField pulse={start.pulse} origin={toolRef} className={FIELD_MASK.tool} />
      {/* Sur téléphone : le titre, le formulaire, puis l'explication. Sur grand écran, le formulaire passe à droite. */}
      <div className="gutter mx-auto grid w-full max-w-[76rem] grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-5 pt-2 pb-24 sm:gap-y-8 sm:pt-[clamp(0.75rem,6svh,3rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:grid-rows-[auto_1fr] lg:gap-y-7 lg:pt-16 lg:pb-32 xl:grid-cols-[minmax(0,1fr)_minmax(0,33rem)] xl:gap-x-16">
        {/* Le titre suit la largeur de sa colonne : quatre lignes, jamais six, vers 1024 px. */}
        <m.div {...rise(0.05)} className={cn(TITLE_FIT, "lg:col-start-1 lg:row-start-1 lg:pt-10")}>
          <Title />
        </m.div>
        <div ref={side} className={cn(LEVEL_WITH_TEXT, "lg:col-start-2 lg:row-span-2 lg:row-start-1")}>
          <m.div {...rise(0.18)} ref={toolRef}>
            {start.tool}
          </m.div>
          <m.p {...rise(0.26)} className="mt-5 text-center text-[0.9375rem] text-muted-foreground">
            {hero.receive.question}{" "}
            <a href={projectConfig.pages.request[locale].path} {...IN_PLACE} className={cn(TEXT_LINK, "touch-target relative inline-block rounded-sm")}>
              {hero.receive.action}
            </a>
          </m.p>
        </div>
        <m.div {...rise(0.26)} className="lg:col-start-1 lg:row-start-2 lg:self-start">
          <p className="max-w-[31rem] text-lead text-muted-foreground">{hero.intro}</p>
          <Facts light={light} className={cn(FACTS_GRID, "mt-8 text-sm text-muted-foreground lg:mt-10")} />
          <Button variant="secondary" size="lg" iconEnd="arrow-down" onClick={onLearnMore} className="mt-8">
            {hero.learnMore}
          </Button>
        </m.div>
      </div>
    </section>
  );
}

/** Création réservée : l'essai local à droite, et le code source pour installer la sienne. */
function DemoHero({ demo, onLearnMore, light }: { demo: DemoStore } & HeroParts) {
  const demoRef = useRef<HTMLDivElement>(null);
  const pulse = useMemo(() => demoPulse(demo), [demo]);
  const { sourceUrl } = projectConfig;
  const { hero } = useMessages(landingMessages);
  const learnMore = (variant: "primary" | "secondary") => (
    <Button variant={variant} size="lg" iconEnd="arrow-down" onClick={onLearnMore}>
      {hero.learnMore}
    </Button>
  );

  return (
    <section className="relative isolate">
      <CipherField pulse={pulse} origin={demoRef} className={FIELD_MASK.demo} />
      <div className="gutter mx-auto grid w-full max-w-[76rem] grid-cols-[minmax(0,1fr)] items-center gap-14 pt-10 pb-24 sm:pt-16 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-16 lg:pt-20 lg:pb-36">
        <div className={TITLE_FIT}>
          <m.div {...rise(0.05)}>
            <Title />
          </m.div>
          <m.p {...rise(0.16)} className="mt-7 max-w-[31rem] text-lead text-muted-foreground">
            {hero.intro}
          </m.p>
          <m.div {...rise(0.26)} className="mt-9 flex flex-wrap gap-3">
            {sourceUrl === null ? (
              learnMore("primary")
            ) : (
              <>
                <ButtonLink href={sourceUrl} {...NEW_TAB} size="lg" icon="github">
                  {hero.viewSource}
                </ButtonLink>
                {learnMore("secondary")}
              </>
            )}
          </m.div>
          <m.div {...rise(0.36)}>
            <Facts light={light} className={cn(FACTS_GRID, "mt-10 text-sm text-muted-foreground")} />
          </m.div>
        </div>
        <m.div {...rise(0.3)}>
          <DemoWindow demo={demo} ref={demoRef} />
        </m.div>
      </div>
    </section>
  );
}
