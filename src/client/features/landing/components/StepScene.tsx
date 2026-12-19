import { AnimatePresence, m, useInView, useReducedMotion } from "motion/react";
import { type ReactNode, useRef, useState } from "react";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { randomGlyphs } from "../../../design-system/glyphs";
import { Icon, type IconName } from "../../../design-system/Icon";
import { EASE_EXIT, EASE_IN_OUT, EASE_OUT } from "../../../design-system/motion";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";

export type Step = 0 | 1 | 2;

/** Le secret de l'exemple : un digicode, assez court pour se lire d'un coup d'œil. */
const PLAIN = "4821B";

/** Où l'on se trouve à chaque étape ; le nom du lieu vient des textes. */
const PLACE_ICONS: Record<Step, IconName> = { 0: "laptop", 1: "link", 2: "unlock" };

/** Cinq lignes de bruit, plus nettes au milieu ; trop longues exprès, leurs bouts se fondent. */
const NOISE_OPACITY = [0.22, 0.42, 0.82, 0.6, 0.26] as const;
const NOISE_LENGTH = 41;

/** La clé, dessinée pour se lire à la taille du code. */
const KEY_PATH =
  "M42 1A41 41 0 1 0 80.82 55.2Q81.6 53 84 53H104V64Q104 68 108 68H119Q123 68 123 64V53H135V60Q135 64 139 64H148Q152 64 152 60V53H159Q161 53 162.5 51.5L170 44Q172 42 170 40L162.5 32.5Q161 31 159 31H84Q81.6 31 80.82 28.8A41 41 0 0 0 42 1ZM19 42a11 11 0 1 1 22 0a11 11 0 1 1-22 0Z";

const SHOWN = "inset(0% 0% 0% 0%)";
const HIDDEN_BELOW = "inset(0% 0% 100% 0%)";

/** Une entrée qui se pose, puis une sortie symétrique jusqu'à la transparence. */
function appear(delay: number, y = 0, duration = 0.24) {
  return {
    initial: { opacity: 0, y },
    animate: { opacity: 1, y: 0, transition: { duration, delay, ease: EASE_OUT } },
    exit: { opacity: 0, transition: { duration: 0.18, ease: EASE_EXIT } },
  };
}

/** Une ligne de texte centrée dans une bande de la scène ; l'écart entre ses pièces vient de `className`. */
function Band({ className, children }: { className: string; children: ReactNode }) {
  return <div className={cn("absolute inset-x-0 flex items-center justify-center leading-tight whitespace-nowrap", className)}>{children}</div>;
}

/**
 * Comment ça marche, dans une enveloppe : au-dessus du rabat, le papier, ce
 * que vous voyez ; dessous, l'encre, ce que garde le serveur. La clé ne quitte
 * jamais le papier. Chaque étape se joue une fois, à son arrivée ; rien ne
 * boucle, et en mouvement réduit chaque étape s'affiche aussitôt.
 */
export function StepScene({ step, className }: { step: Step; className?: string | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.35 });
  const reduce = useReducedMotion() ?? false;
  const [noise] = useState(() => NOISE_OPACITY.map(() => randomGlyphs(NOISE_LENGTH)));
  // La scène qui s'ouvre directement sur la lecture montre d'abord le bruit et la clé, puis les efface.
  const [firstStep] = useState(step);
  const read = step === 2;
  const { scene } = useMessages(landingMessages);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn("@container relative isolate aspect-[560/460] w-full overflow-hidden rounded-window bg-card shadow-card select-none", className)}
    >
      {/* L'encre : ce que garde le serveur. Elle retient l'ombre du rabat, qui ne déborde pas sur le papier. */}
      <div className="absolute inset-x-0 top-[44%] bottom-0 -z-10 overflow-hidden ink-surface">
        {seen ? (
          <m.svg
            viewBox="0 0 560 190"
            className="absolute inset-x-0 top-0 h-auto w-full fill-current font-mono [mask-image:linear-gradient(90deg,transparent,#000_14%_86%,transparent)]"
            initial={firstStep === 2 || reduce ? { opacity: 1, clipPath: SHOWN } : { opacity: 1, clipPath: HIDDEN_BELOW }}
            animate={
              read
                ? { opacity: 0, clipPath: reduce ? SHOWN : HIDDEN_BELOW, transition: { duration: 0.3, delay: firstStep === 2 ? 0.35 : 0, ease: EASE_EXIT } }
                : { opacity: 1, clipPath: SHOWN, transition: { duration: 0.28, delay: 0.16, ease: EASE_IN_OUT } }
            }
          >
            {noise.map((line, index) => (
              <text key={NOISE_OPACITY[index]} x="280" y={30 + index * 33} textAnchor="middle" fontSize="23" fontWeight="420" letterSpacing="0.8" opacity={NOISE_OPACITY[index]}>
                {line}
              </text>
            ))}
          </m.svg>
        ) : null}

        {/* Le rabat : le papier descend en pointe sur l'encre. */}
        <svg viewBox="0 0 560 68" preserveAspectRatio="none" className="absolute inset-x-0 -top-px z-10 h-[26%] w-full fill-card drop-shadow-[0_10px_12px_rgb(0_0_0/0.22)]">
          <path d="M0 0H560V3L292 65Q280 68 268 65L0 3Z" />
          <path d="M560 3L292 65Q280 68 268 65L0 3" fill="none" className="stroke-border-strong" vectorEffect="non-scaling-stroke" />
        </svg>

        <AnimatePresence initial={false}>
          {seen && read ? (
            <m.div key="vide" {...appear(firstStep === 2 ? 0.55 : 0.2)} className="absolute inset-x-0 top-[24%] flex h-[48%] items-center justify-center">
              <span className="text-[clamp(19px,5.7cqi,32px)] font-[510] tracking-[-0.033em]">{scene.dead}</span>
            </m.div>
          ) : null}
        </AnimatePresence>

        <div className="absolute inset-x-0 bottom-0 flex h-[28%] items-center justify-between px-[5.7cqi] text-[clamp(14px,3cqi,17px)] font-[530] @max-[400px]:px-[5.25cqi]">
          <span className="inline-flex items-center gap-[0.45em]">
            <Icon name="server" className="size-[1.28em]" />
            {scene.server}
          </span>
          <span className="relative grid justify-items-end text-[clamp(13px,2.85cqi,16px)] font-[410]">
            <AnimatePresence initial={false}>
              <m.span
                key={read ? "efface" : "bruit"}
                {...appear(read ? (firstStep === 2 ? 0.45 : 0.2) : 0)}
                className="col-start-1 row-start-1 inline-flex items-center gap-[0.45em] whitespace-nowrap"
              >
                <Icon name={read ? "trash" : "eye-off"} className="size-[1.28em] text-ink-muted" />
                {read ? scene.erased : scene.noise}
              </m.span>
            </AnimatePresence>
          </span>
        </div>
      </div>

      {seen ? (
        <>
          {/* Où l'on se trouve. */}
          <AnimatePresence initial>
            <m.div key={step} {...appear(0, 0, 0.2)} className="absolute inset-x-0 top-0 h-[20%] @max-[400px]:h-[21%]">
              <Band className="h-full gap-[0.45em] text-[clamp(14px,3.25cqi,19px)] font-[540]">
                <Icon name={PLACE_ICONS[step]} className="size-[1.28em]" />
                {scene.places[step]}
              </Band>
            </m.div>
          </AnimatePresence>

          {/* Ce qui se lit sur le papier. La clé garde sa place d'une étape à l'autre. */}
          <AnimatePresence initial>
            {step === 0 ? (
              <m.div
                key="code"
                {...appear(0, 5, 0.22)}
                className="absolute top-[28.9%] right-[47%] flex -translate-y-1/2 items-center gap-[5.4cqi]"
              >
                <span className="font-mono text-[11.43cqi] leading-none font-[520] tracking-[-0.055em]">{PLAIN}</span>
                <svg viewBox="-2 -2 36 36" className="size-[6.43cqi] fill-none stroke-soft">
                  <path d="M0 16h32M16 0v32" strokeWidth="3.25" strokeLinecap="round" />
                </svg>
              </m.div>
            ) : step === 1 ? (
              <m.div
                key="lien"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0, transition: { duration: 0.28, ease: EASE_OUT } }}
                exit={{ opacity: 0, transition: { duration: 0.18, ease: EASE_EXIT } }}
                className="absolute top-[28.9%] right-[46.8%] -translate-y-1/2 font-mono text-[14.64cqi] leading-none font-medium tracking-[-0.045em]"
              >
                {scene.link}
                <span className="text-seal">#</span>
              </m.div>
            ) : (
              <m.div
                key="lu"
                {...appear(reduce ? 0.18 : firstStep === 2 ? 0.25 : 0.12)}
                className="absolute inset-x-0 top-[28.9%] flex -translate-y-1/2 justify-center font-mono text-[15.71cqi] leading-none font-[520] tracking-[-0.055em]"
              >
                <CipherText text={PLAIN} mode="decipher" />
              </m.div>
            )}
          </AnimatePresence>

          <m.svg
            viewBox="0 0 173 84"
            className="absolute top-[28.9%] left-[58.6%] w-[30.9%] -translate-y-1/2 fill-seal"
            initial={firstStep === 2 ? { opacity: 1, x: 0, y: 0 } : { opacity: 0, x: 0, y: -8 }}
            animate={
              read
                ? // La clé rejoint le code qu'elle ouvre ; en mouvement réduit, elle s'efface sur place, avant lui.
                  reduce
                  ? { opacity: 0, x: 0, y: 0, transition: { duration: 0.18, ease: EASE_EXIT } }
                  : { opacity: 0, x: "-30%", y: 0, transition: { duration: 0.36, delay: firstStep === 2 ? 0.2 : 0, ease: EASE_IN_OUT } }
                : { opacity: 1, x: 0, y: 0, transition: { duration: 0.26, delay: 0.06, ease: EASE_OUT } }
            }
          >
            <path fillRule="evenodd" d={KEY_PATH} />
          </m.svg>

          {/* Ce que dit l'étape, sous l'équation. */}
          <AnimatePresence initial>
            {step === 0 ? (
              <m.div key="chiffre" {...appear(0.1)} className="absolute inset-x-0 top-[38%] h-[11%] @max-[400px]:top-[37%]">
                <Band className="h-full gap-[0.45em] text-[clamp(13px,3cqi,17px)] text-muted-foreground">{scene.encrypts}</Band>
              </m.div>
            ) : step === 1 ? (
              <m.div key="trajet" {...appear(0)} className="absolute inset-x-0 top-[38%] h-[11%] @max-[400px]:top-[37%]">
                <Band className="h-full gap-[1em] text-[clamp(13px,3cqi,17px)] @max-[400px]:gap-[0.8em]">
                  {scene.you}
                  <m.svg
                    viewBox="0 0 96 20"
                    className="h-5 w-[17cqi] overflow-visible fill-none stroke-muted-foreground"
                    initial={reduce ? false : { clipPath: "inset(0% 100% 0% 0%)" }}
                    animate={{ clipPath: SHOWN, transition: { duration: 0.26, delay: 0.08, ease: EASE_IN_OUT } }}
                  >
                    <path d="M1 10H94M87 3l7 7-7 7" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </m.svg>
                  <m.span {...appear(0.24)} className="font-[540]">
                    {scene.recipient}
                  </m.span>
                </Band>
              </m.div>
            ) : (
              <m.div key="dechiffre" {...appear(firstStep === 2 ? 0.8 : 0.54)} className="absolute inset-x-0 top-[38%] h-[11%] @max-[400px]:top-[37%]">
                <Band className="h-full gap-[0.45em] text-[clamp(13px,3cqi,17px)] text-muted-foreground">
                  <Icon name="key" className="size-[1.28em] text-seal-text" />
                  {scene.decrypted}
                </Band>
              </m.div>
            )}
          </AnimatePresence>
        </>
      ) : null}
    </div>
  );
}
