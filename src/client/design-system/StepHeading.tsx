import { AutoHeight } from "./AutoHeight";
import { Heading, type HeadingProps } from "./Heading";
import { InTurn } from "./InTurn";

export interface StepHeadingProps extends HeadingProps {
  /** Change quand l'écran passe à une autre étape, jamais avec la langue : le titre prendrait le focus. */
  step: string;
}

/** Le titre d'un écran qui avance sur place. */
export function StepHeading({ step, ...heading }: StepHeadingProps) {
  return (
    <AutoHeight>
      <InTurn id={step}>
        <Heading {...heading} />
      </InTurn>
    </AutoHeight>
  );
}
