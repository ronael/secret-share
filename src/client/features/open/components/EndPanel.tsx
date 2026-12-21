import { type CSSProperties, useEffect, useState } from "react";
import { Noise } from "../../../design-system/Noise";
import { Panel } from "./Panel";

/**
 * Plus rien à ouvrir. Le pli est vide : le bruit s'y dissipe, il n'en reste qu'une trace,
 * et le texte dit à la place ce qui s'est passé et quoi faire.
 */
export function EndPanel({ body }: { body: string }) {
  const [cleared, setCleared] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setCleared(0.86));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <Panel className="justify-center px-5 py-7 sm:px-7">
      <Noise
        style={{ "--cleared": cleared } as CSSProperties}
        className="noise-veil absolute inset-0 overflow-hidden px-5 py-4 text-[0.8125rem] leading-[1.6] tracking-[0.04em] text-ink-muted/50 duration-900 [--hole:150%_100%] sm:px-7 sm:[--hole:72%_115%]"
      />
      <p className="relative max-w-[27rem] text-lead text-ink-foreground">{body}</p>
    </Panel>
  );
}
