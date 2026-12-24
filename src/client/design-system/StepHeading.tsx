import { useRef } from "react";
import { AutoHeight } from "./AutoHeight";
import { Heading, type HeadingProps } from "./Heading";
import { InTurn } from "./InTurn";

export interface StepHeadingProps extends HeadingProps {
  /** Change quand l'écran passe à une autre étape, jamais avec la langue : le titre prendrait le focus. */
  step: string;
  /** Le titre change seul, au retour sur l'onglet par exemple : il laisse le focus à qui écrivait ailleurs dans la page. */
  quiet?: boolean;
}

/** Le titre d'un écran qui avance sur place. */
export function StepHeading({ step, quiet = false, focusOnMount = false, ...heading }: StepHeadingProps) {
  // Le premier titre d'un écran prend toujours le focus : le bouton pressé s'en est allé avec l'écran d'avant.
  const first = useRef(step);
  return (
    <AutoHeight>
      <InTurn id={step}>
        <Heading {...heading} focusOnMount={focusOnMount && !(quiet && step !== first.current)} />
      </InTurn>
    </AutoHeight>
  );
}
