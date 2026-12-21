import { useInView } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import { Button } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import type { Pulse } from "../pulse";
import { CipherField } from "./CipherField";
import { Reveal } from "./Reveal";

/** Le bruit du haut de page revient autour du bouton, et s'éteint avant le texte. */
const FIELD_MASK =
  "-z-10 [mask-image:linear-gradient(to_bottom,transparent_50%,#000_72%,transparent)] sm:[mask-image:radial-gradient(ellipse_34%_60%_at_88%_50%,#000_20%,transparent_85%)]";

/** La fin de la page, une fois tout lu : revenir au formulaire sans remonter soi-même. */
export function ClosingSection({ onCreate }: { onCreate: () => void }) {
  const { closing } = useMessages(landingMessages);
  const action = useRef<HTMLDivElement>(null);
  const seen = useInView(action, { once: true, margin: "0px 0px -15% 0px" });
  // Une onde part du bouton quand il entre à l'écran, comme celle d'un secret qu'on scelle.
  const wave = useRef<(() => void) | null>(null);
  const pulse = useMemo<Pulse>(
    () => ({
      subscribe: (listener) => {
        wave.current = listener;
        return () => {
          wave.current = null;
        };
      },
    }),
    [],
  );
  useEffect(() => {
    if (seen) wave.current?.();
  }, [seen]);

  return (
    <section aria-labelledby="fin-titre" className="relative isolate">
      <CipherField pulse={pulse} origin={action} className={FIELD_MASK} />
      <Reveal className="gutter mx-auto flex w-full max-w-[76rem] flex-col items-start gap-8 py-20 sm:flex-row sm:items-center sm:justify-between sm:gap-12 lg:py-28">
        <Heading id="fin-titre" level={2} size="heading" lead={closing.lead} soft={closing.soft} />
        <div ref={action} className="shrink-0 max-sm:w-full">
          <Button size="lg" iconEnd="arrow-up" onClick={onCreate} className="max-sm:w-full">
            {closing.create}
          </Button>
        </div>
      </Reveal>
    </section>
  );
}
