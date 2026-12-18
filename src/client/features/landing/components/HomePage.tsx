import { useRef } from "react";
import type { DemoStore } from "../store";
import { FilesSection } from "./FilesSection";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { OpenSourceSection } from "./OpenSourceSection";
import { ServerSection } from "./ServerSection";

/** Page d'accueil : ce que fait le service, essayé sur place, puis comment et à quelles conditions. */
export function HomePage({ demo, origin }: { demo: DemoStore; origin: string }) {
  const steps = useRef<HTMLElement>(null);
  return (
    <>
      <Hero
        demo={demo}
        onLearnMore={() => {
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          steps.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        }}
      />
      <HowItWorks ref={steps} />
      <ServerSection />
      <FilesSection />
      <OpenSourceSection origin={origin} />
    </>
  );
}
