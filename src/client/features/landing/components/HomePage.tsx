import { useRef } from "react";
import { ClosingSection } from "./ClosingSection";
import { FilesSection } from "./FilesSection";
import { Hero, type HeroStart } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { OpenSourceSection } from "./OpenSourceSection";
import { ServerSection } from "./ServerSection";

/** Page d'accueil : de quoi s'en servir tout de suite, puis comment ça marche et à quelles conditions. */
export function HomePage({ start, origin }: { start: HeroStart; origin: string }) {
  const steps = useRef<HTMLElement>(null);
  return (
    <>
      <Hero
        start={start}
        onLearnMore={() => {
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          steps.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        }}
      />
      <HowItWorks ref={steps} />
      <ServerSection />
      <FilesSection />
      <OpenSourceSection origin={origin} />
      {start.kind === "tool" ? <ClosingSection onCreate={start.onCreate} /> : null}
    </>
  );
}
