import { type Ref, useEffect, useRef, useState } from "react";
import { isPublished, projectConfig } from "../../../../project/config/index";
import { IN_PLACE } from "../../../core/links";
import { cn } from "../../../design-system/cn";
import { Heading } from "../../../design-system/Heading";
import { Template } from "../../../design-system/Template";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useLocale, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";
import { type Step, StepScene } from "./StepScene";

/** Les trois temps d'un secret ; sur grand écran, la scène suit la lecture. */
export function HowItWorks({ ref }: { ref?: Ref<HTMLElement> }) {
  const [active, setActive] = useState<Step>(0);
  const { steps } = useMessages(landingMessages);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const element = list.current;
    if (element === null) return;
    // L'étape active est la dernière dont le haut a passé le milieu de l'écran. Elle se relit
    // en entier à chaque passage : un saut de page n'annonce que les étapes qu'il laisse à l'écran.
    const read = () => {
      const passed = [...element.children].filter((item) => item.getBoundingClientRect().top <= window.innerHeight / 2).length;
      setActive(Math.min(2, Math.max(0, passed - 1)) as Step);
    };
    const observer = new IntersectionObserver(read, { rootMargin: "0px 0px -50% 0px" });
    for (const item of [element, ...element.children]) observer.observe(item);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} tabIndex={-1} aria-labelledby="etapes-titre" className="gutter mx-auto w-full max-w-[76rem] scroll-mt-6 py-24 outline-none lg:pt-32 lg:pb-20">
      <Reveal>
        <Heading id="etapes-titre" level={2} size="heading" lead={steps.title} />
      </Reveal>
      <div className="mt-14 grid gap-16 lg:mt-6 lg:grid-cols-[1fr_1.08fr] lg:gap-20">
        <ol ref={list} className="grid gap-20 lg:gap-0">
          {steps.items.map((step, index) => {
            return (
              <li key={step.title} className="lg:flex lg:min-h-[55vh] lg:flex-col lg:justify-center">
                <StepScene step={index as Step} className="mb-8 lg:hidden" />
                <p className={cn("font-mono text-sm transition-colors duration-500", active === index ? "text-seal-text" : "text-muted-foreground")}>
                  {String(index + 1).padStart(2, "0")}
                </p>
                {/* Les étapes en retrait passent en gris, sans pâlir : leur texte reste lisible partout. */}
                <h3
                  className={cn(
                    "mt-3 text-[1.625rem] leading-tight font-medium tracking-[-0.03em] text-balance text-foreground transition-colors duration-500 ease-out",
                    active !== index && "lg:text-muted-foreground",
                  )}
                >
                  {step.title}
                </h3>
                <p className="mt-4 max-w-[30rem] text-lead text-muted-foreground">
                  <StepText text={step.body} />
                </p>
              </li>
            );
          })}
        </ol>
        <div className="hidden lg:block">
          <div className="sticky top-[max(6rem,calc(50vh-15rem))]">
            <StepScene step={active} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** Le texte d'une étape. La dernière mène à la page qui dit ce que devient un mot de passe envoyé par mail, si ce site la publie. */
export function StepText({ text }: { text: string }) {
  const locale = useLocale();
  const { mail } = useMessages(landingMessages).steps;
  return (
    <Template
      text={text}
      slots={{
        mail: isPublished("sentPassword") ? (
          <a href={projectConfig.pages.sentPassword[locale].path} {...IN_PLACE} className={TEXT_LINK}>
            {mail}
          </a>
        ) : (
          mail
        ),
      }}
    />
  );
}
