import { useRef } from "react";
import { projectConfig } from "../../../../project/config/index";
import type { DemoStore } from "../store";
import { AskSection } from "./AskSection";
import { ClosingSection } from "./ClosingSection";
import { FilesSection } from "./FilesSection";
import { Hero, type HeroStart } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { OpenSourceSection } from "./OpenSourceSection";
import { ProofSection } from "./ProofSection";
import { RecipientSection } from "./RecipientSection";
import { ServerSection } from "./ServerSection";

export interface HomePageProps {
  start: HeroStart;
  /** L'essai de la taille, plus bas dans la page. */
  trial: DemoStore;
  origin: string;
}

/** Page d'accueil : de quoi s'en servir tout de suite, de quoi le vérifier, puis comment ça marche et à quelles conditions. */
export function HomePage({ start, trial, origin }: HomePageProps) {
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
      <ProofSection trial={trial} />
      <HowItWorks ref={steps} />
      <RecipientSection />
      <ServerSection />
      <FilesSection />
      {projectConfig.creation === "public" ? <AskSection /> : null}
      <OpenSourceSection origin={origin} />
      {start.kind === "tool" ? <ClosingSection onCreate={start.onCreate} /> : null}
    </>
  );
}
