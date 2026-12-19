import { type Ref, useEffect, useRef, useState } from "react";
import { cn } from "../../../design-system/cn";
import { Heading } from "../../../design-system/Heading";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";
import { type Step, StepScene } from "./StepScene";

/** Les trois temps d'un secret ; sur grand écran, la scène suit la lecture. */
export function HowItWorks({ ref }: { ref?: Ref<HTMLElement> }) {
  const [active, setActive] = useState<Step>(0);
  const { steps } = useMessages(landingMessages);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    // L'étape active est celle qui croise le milieu de l'écran.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = items.current.indexOf(entry.target as HTMLLIElement);
          if (index === 0 || index === 1 || index === 2) setActive(index);
        }
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const item of items.current) if (item !== null) observer.observe(item);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} aria-labelledby="etapes-titre" className="mx-auto w-full max-w-[76rem] scroll-mt-6 px-5 py-24 sm:px-8 lg:pt-32 lg:pb-20">
      <Reveal>
        <Heading
          id="etapes-titre"
          level={2}
          size="heading"
          lead={steps.lead}
          soft={steps.soft}
          className="max-w-[44rem]"
        />
      </Reveal>
      <div className="mt-14 grid gap-16 lg:mt-6 lg:grid-cols-[1fr_1.08fr] lg:gap-20">
        <ol className="grid gap-20 lg:gap-0">
          {steps.items.map((step, index) => (
            <li
              key={step.title}
              ref={(element) => {
                items.current[index] = element;
              }}
              className={cn(
                "transition-opacity duration-500 ease-out lg:flex lg:min-h-[55vh] lg:flex-col lg:justify-center",
                active === index ? "lg:opacity-100" : "lg:opacity-35",
              )}
            >
              <StepScene step={index as Step} className="mb-8 lg:hidden" />
              <p className={cn("font-mono text-sm transition-colors duration-500", active === index ? "text-seal-text" : "text-muted-foreground")}>
                {String(index + 1).padStart(2, "0")}
              </p>
              <h3 className="mt-3 text-[1.625rem] leading-tight font-medium tracking-[-0.03em] text-balance">{step.title}</h3>
              <p className="mt-4 max-w-[30rem] text-lead text-muted-foreground">{step.body}</p>
              <p className="mt-5 max-w-[30rem] border-t border-border pt-4 text-base text-muted-foreground">
                <span className="font-medium text-foreground">{steps.instead}</span> {step.instead}
              </p>
            </li>
          ))}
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
