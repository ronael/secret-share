import { AnimatePresence, m, useInView, useReducedMotion } from "motion/react";
import { type CSSProperties, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { randomGlyphs } from "../../../design-system/glyphs";
import { Icon, type IconName } from "../../../design-system/Icon";
import { EASE_EXIT, EASE_OUT } from "../../../design-system/motion";

export type Step = 0 | 1 | 2;

type Point = { x: number; y: number };

/** Écart entre une icône et le départ d'un trajet. */
const GAP = 6;
/** Sous l'icône : l'étiquette, puis la bulle, à ces distances de son bord. */
const LABEL_OFFSET = 8;
const BUBBLE_OFFSET = 34;

/**
 * La scène en pixels réels, recalculée à chaque taille : les trajets partent
 * des côtés des icônes, jamais de dessous, là où vivent étiquettes et bulles.
 */
function layout(width: number, height: number) {
  const icon = width >= 480 ? 60 : 44;
  const half = icon / 2 + GAP;
  const sender = { x: width * 0.17, y: height * 0.58 };
  const server = { x: width * 0.5, y: height * 0.25 };
  const recipient = { x: width * 0.83, y: height * 0.58 };
  // Le lien passe par votre messagerie : une courbe qui descend loin du serveur.
  const lowest = height * 0.8;
  const control = { x: width / 2, y: 2 * lowest - sender.y };
  const toServer = `M${sender.x} ${sender.y - half}L${server.x - half} ${server.y}`;
  const byMessage = `M${sender.x + half} ${sender.y}Q${control.x} ${control.y} ${recipient.x - half} ${recipient.y}`;
  const fromServer = `M${server.x + half} ${server.y}L${recipient.x} ${recipient.y - half}`;
  return {
    icon,
    sender,
    server,
    recipient,
    paths: { 0: toServer, 1: byMessage, 2: fromServer } as Record<Step, string>,
    messaging: { x: width / 2, y: lowest + 10 },
  };
}

function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      setSize((current) => (current?.width === width && current.height === height ? current : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

const PLAIN = "4821B";

const SWAP = {
  initial: { opacity: 0, scale: 0.92, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: 0.3, ease: EASE_OUT } },
  exit: { opacity: 0, scale: 0.92, filter: "blur(4px)", transition: { duration: 0.18, ease: EASE_EXIT } },
};

/** Un texte qui se chiffre et se déchiffre en boucle tant qu'il est à l'écran. */
function Breathing({ text, playing }: { text: string; playing: boolean }) {
  const [plain, setPlain] = useState(true);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setPlain((value) => !value), 1900);
    return () => clearInterval(timer);
  }, [playing]);
  return <CipherText text={text} mode={plain ? "decipher" : "encipher"} />;
}

function Bubble({ children, tone = "paper", size = "md" }: { children: ReactNode; tone?: "paper" | "ink" | "muted"; size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full font-mono whitespace-nowrap",
        size === "md" ? "h-7 min-w-16 px-2.5 text-[0.75rem]" : "h-5 px-1.5 text-[0.625rem] tracking-[0.02em]",
        tone === "ink" && "bg-ink text-ink-foreground shadow-[inset_0_0_0_1px_var(--ink-border),0_1px_2px_hsl(var(--shadow-tint)/0.24)]",
        tone === "paper" && "bg-raised text-foreground shadow-raised",
        tone === "muted" && "bg-muted text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)]",
      )}
    >
      {children}
    </span>
  );
}

function Actor({ at, size, icon, label, children }: { at: Point; size: number; icon: IconName; label: string; children: ReactNode }) {
  const half = size / 2;
  return (
    <div className="absolute size-0" style={{ left: at.x, top: at.y }}>
      <span
        className="absolute grid place-items-center rounded-[14px] bg-raised text-foreground shadow-raised"
        style={{ width: size, height: size, left: -half, top: -half }}
      >
        <Icon name={icon} className={size >= 56 ? "size-6" : "size-5"} />
      </span>
      <span
        className={cn("absolute -translate-x-1/2 font-medium whitespace-nowrap", size >= 56 ? "text-sm" : "text-[0.8125rem]")}
        style={{ top: half + LABEL_OFFSET }}
      >
        {label}
      </span>
      <div className="absolute grid h-7 -translate-x-1/2 place-items-center" style={{ top: half + BUBBLE_OFFSET + (size >= 56 ? 2 : 0) }}>
        <AnimatePresence mode="wait" initial={false}>
          {children}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Swapping({ id, children }: { id: string; children: ReactNode }) {
  return (
    <m.span key={id} variants={SWAP} initial="initial" animate="animate" exit="exit" className="block">
      {children}
    </m.span>
  );
}

/**
 * Ce qui circule, posé sur son trajet ; il part, file, puis se fond dans l'arrivée.
 * Immobile (mouvement réduit), il reste au milieu du trajet : l'information demeure.
 */
function Packet({ path, still, children }: { path: string; still: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null || still) return;
    const animation = element.animate(
      [
        { offset: 0, offsetDistance: "4%", opacity: 0, easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
        { offset: 0.1, opacity: 1 },
        { offset: 0.62, opacity: 1 },
        { offset: 0.72, offsetDistance: "96%", opacity: 0 },
        { offset: 1, offsetDistance: "96%", opacity: 0 },
      ],
      { duration: 2600, iterations: Number.POSITIVE_INFINITY },
    );
    return () => animation.cancel();
  }, [still]);
  const style: CSSProperties = {
    offsetPath: `path("${path}")`,
    offsetRotate: "0deg",
    offsetAnchor: "center",
    ...(still ? { offsetDistance: "50%", opacity: 1 } : { opacity: 0 }),
  };
  return (
    <span ref={ref} className="absolute top-0 left-0 z-10" style={style}>
      {children}
    </span>
  );
}

/**
 * Les trois temps d'un secret, joués entre l'expéditeur, le serveur et le
 * destinataire. Ce qui circule est montré tel que le verrait un observateur.
 */
export function StepScene({ step, className }: { step: Step; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useSize(ref);
  const inView = useInView(ref, { margin: "-10% 0px -10% 0px" });
  const reduce = useReducedMotion() ?? false;
  const playing = inView && !reduce;
  const [noise] = useState(() => randomGlyphs(6));
  const scene = size === null ? null : layout(size.width, size.height);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn(
        "relative aspect-[6/5] w-full overflow-hidden rounded-window bg-card shadow-card",
        "bg-[radial-gradient(var(--border-strong)_1px,transparent_1.2px)] [background-size:20px_20px] [background-position:center]",
        className,
      )}
    >
      {scene !== null && size !== null ? (
        <>
          <svg viewBox={`0 0 ${size.width} ${size.height}`} className="absolute inset-0 size-full">
            {([0, 2, 1] as const).map((path) => (
              <path
                key={path}
                d={scene.paths[path]}
                fill="none"
                strokeLinecap="round"
                strokeWidth={path === step ? 1.5 : 1}
                strokeDasharray={path === step ? undefined : "3 5"}
                className={cn("transition-[stroke] duration-500", path === step ? "stroke-foreground/45" : "stroke-foreground/15")}
              />
            ))}
          </svg>

          <span
            className={cn(
              "absolute -translate-x-1/2 rounded-full bg-background/80 px-2.5 py-0.5 text-[0.75rem] whitespace-nowrap text-muted-foreground backdrop-blur-sm transition-opacity duration-500",
              step === 1 ? "opacity-100" : "opacity-0",
            )}
            style={{ left: scene.messaging.x, top: scene.messaging.y }}
          >
            votre messagerie
          </span>

          {playing || reduce ? (
            <Packet key={`${step}-${scene.paths[step]}`} path={scene.paths[step]} still={reduce}>
              {step === 1 ? (
                <Bubble size="sm">
                  <span className="text-muted-foreground">#</span>
                  <span className="text-seal-text">clé</span>
                </Bubble>
              ) : (
                <Bubble size="sm" tone="ink">
                  {noise.slice(0, 4)}
                </Bubble>
              )}
            </Packet>
          ) : null}

          <Actor at={scene.sender} size={scene.icon} icon="laptop" label="Vous">
            {step === 0 ? (
              <Swapping id="ecrit">
                <Bubble>
                  <Breathing text={PLAIN} playing={playing} />
                </Bubble>
              </Swapping>
            ) : step === 1 ? (
              <Swapping id="lien">
                <Bubble>
                  lien<span className="text-seal-text">#clé</span>
                </Bubble>
              </Swapping>
            ) : (
              <Swapping id="envoye">
                <Bubble tone="muted">envoyé</Bubble>
              </Swapping>
            )}
          </Actor>

          <Actor at={scene.server} size={scene.icon} icon="server" label="Serveur">
            {step === 2 ? (
              <Swapping id="efface">
                <Bubble tone="muted">
                  <span className="line-through decoration-foreground/40">{noise}</span>
                </Bubble>
              </Swapping>
            ) : (
              <Swapping id="bruit">
                <Bubble tone="ink">{noise}</Bubble>
              </Swapping>
            )}
          </Actor>

          <Actor at={scene.recipient} size={scene.icon} icon="laptop" label="Destinataire">
            {step === 0 ? (
              <Swapping id="attente">
                <Bubble tone="muted">…</Bubble>
              </Swapping>
            ) : step === 1 ? (
              <Swapping id="recu">
                <Bubble>
                  lien<span className="text-seal-text">#clé</span>
                </Bubble>
              </Swapping>
            ) : (
              <Swapping id="lu">
                <Bubble>
                  <Breathing text={PLAIN} playing={playing} />
                </Bubble>
              </Swapping>
            )}
          </Actor>
        </>
      ) : null}
    </div>
  );
}
