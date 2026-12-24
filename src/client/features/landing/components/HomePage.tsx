import { useRef } from "react";
import { isPublished } from "../../../../project/config/index";
import type { DemoStore } from "../store";
import { AskSection } from "./AskSection";
import { ClosingSection } from "./ClosingSection";
import { CompareSection } from "./CompareSection";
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
          // Le focus suit : sinon, au clavier, la touche Tab ramènerait aussitôt en haut de la page.
          steps.current?.focus({ preventScroll: true });
          steps.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        }}
      />
      <ProofSection trial={trial} />
      <HowItWorks ref={steps} />
      <RecipientSection />
      <ServerSection />
      <FilesSection />
      {isPublished("request") ? <AskSection /> : null}
      <OpenSourceSection origin={origin} />
      {isPublished("compare") ? <CompareSection /> : null}
      {start.kind === "tool" ? <ClosingSection onCreate={start.onCreate} /> : null}
    </>
  );
}
