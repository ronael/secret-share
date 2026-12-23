import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";
import { Reveal } from "./Reveal";

export const CHUNKS = 40;

/** Un fichier qui se découpe et se chiffre morceau par morceau, en boucle tant qu'il est visible. */
function ChunkVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-15% 0px -15% 0px" });
  const reduce = useReducedMotion() ?? false;
  const [sealed, setSealed] = useState(false);
  const { files } = useMessages(landingMessages);

  useEffect(() => {
    if (!inView || reduce) return;
    const first = setTimeout(() => setSealed(true), 500);
    const timer = setInterval(() => setSealed((value) => !value), 3600);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [inView, reduce]);

  return (
    <div ref={ref} aria-hidden="true" className="rounded-window bg-card p-5 shadow-card sm:p-7">
      <div className="flex items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-muted text-foreground shadow-[inset_0_0_0_1px_var(--border)]">
          <Icon name="file" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-mono text-[0.9375rem]">
            <CipherText text={files.sampleName} mode={sealed ? "encipher" : "decipher"} />
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">{sealed ? files.rounded : files.sampleSize}</p>
        </div>
      </div>
      <div className="mt-7 grid grid-cols-20 gap-1 sm:gap-1.5">
        {Array.from({ length: CHUNKS }, (_, index) => {
          const last = index === CHUNKS - 1;
          return (
            <span
              key={index}
              className={cn(
                "h-8 rounded-[4px] transition-[background-color,box-shadow] duration-300 ease-out sm:h-10",
                !sealed && "bg-muted shadow-[inset_0_0_0_1px_var(--border)]",
                sealed && (last ? "bg-seal" : "bg-ink shadow-[inset_0_1px_0_oklch(1_0_0/0.1)] dark:bg-foreground/70"),
              )}
              style={{ transitionDelay: `${(sealed ? index : CHUNKS - index) * 22}ms` }}
            />
          );
        })}
      </div>
      <p className="mt-5 text-sm text-muted-foreground">{files.chunks(CHUNKS)}</p>
    </div>
  );
}

export function FilesSection() {
  const { files } = useMessages(landingMessages);
  return (
    <section aria-labelledby="fichiers-titre" className="gutter mx-auto w-full max-w-[76rem] py-24 lg:py-36">
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-20">
        <Reveal>
          <Heading id="fichiers-titre" level={2} size="heading" lead={files.lead} soft={files.soft} />
          <p className="mt-6 max-w-[30rem] text-lead text-muted-foreground">{files.body}</p>
        </Reveal>
        <Reveal delay={0.1}>
          <ChunkVisual />
        </Reveal>
      </div>
    </section>
  );
}
