import { m } from "motion/react";
import { useRef } from "react";
import { projectConfig } from "../../../../project/config/index";
import { Button, ButtonLink } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { EASE_OUT } from "../../../design-system/motion";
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
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  transition: { duration: 0.8, delay, ease: EASE_OUT },
});

export function Hero({ demo, onLearnMore }: { demo: DemoStore; onLearnMore: () => void }) {
  const demoRef = useRef<HTMLDivElement>(null);
  const { sourceUrl, creation, paths } = projectConfig;
  const learnMore = (variant: "primary" | "secondary") => (
    <Button variant={variant} size="lg" iconEnd="arrow-down" onClick={onLearnMore}>
      Comment ça marche
    </Button>
  );

  return (
    <section className="relative isolate">
      <CipherField
        demo={demo}
        origin={demoRef}
        className="-z-10 [mask-image:linear-gradient(to_bottom,transparent_44%,#000_66%,#000_88%,transparent)] lg:[mask-image:radial-gradient(ellipse_62%_78%_at_74%_46%,#000_25%,transparent_78%)]"
      />
      <div className="mx-auto grid w-full max-w-[76rem] items-center gap-14 px-5 pt-10 pb-24 sm:px-8 sm:pt-16 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:pt-20 lg:pb-36">
        <div>
          <m.div {...rise(0.05)}>
            <Heading level={1} size="display" lead="Un lien, une lecture." soft="Le serveur, lui, ne lit rien." />
          </m.div>
          <m.p {...rise(0.16)} className="mt-7 max-w-[31rem] text-lead text-muted-foreground">
            Mots de passe, clés, fichiers&nbsp;: chiffrés dans votre navigateur, lisibles une seule fois, puis effacés.
          </m.p>
          <m.div {...rise(0.26)} className="mt-9 flex flex-wrap gap-3">
            {creation === "public" ? (
              <>
                <ButtonLink href={paths.create} size="lg" icon="lock">
                  Créer un secret
                </ButtonLink>
                {learnMore("secondary")}
              </>
            ) : sourceUrl === null ? (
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
          <m.ul {...rise(0.36)} className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {FACTS.map((fact) => (
              <li key={fact.label} className="flex items-center gap-2">
                <Icon name={fact.icon} className="size-4" />
                {fact.label}
              </li>
            ))}
          </m.ul>
        </div>
        <m.div {...rise(0.3)}>
          <DemoWindow demo={demo} ref={demoRef} />
        </m.div>
      </div>
    </section>
  );
}
