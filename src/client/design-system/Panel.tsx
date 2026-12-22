import { AnimatePresence, m } from "motion/react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { cn } from "./cn";
import { Crossfade } from "./Crossfade";
import { Icon, type IconName } from "./Icon";
import { EASE_EXIT, EASE_OUT } from "./motion";
import { Noise } from "./Noise";

/**
 * Le contenu du pli à une étape. Le tout garde la même hauteur d'une étape à l'autre, même
 * quand l'en-tête passe sur deux lignes : le bouton ne bouge pas sous le doigt.
 */
export function Panel({ ref, className, children }: { ref?: Ref<HTMLDivElement>; className?: string; children: ReactNode }) {
  return (
    <div
      ref={ref}
      className={cn(
        "relative flex min-h-[calc(clamp(9.5rem,26svh,14rem)+2.75rem)] flex-col sm:min-h-[calc(clamp(9.5rem,26svh,14rem)+3rem)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** La ligne du haut du pli : ce qu'il contient, ou où il en est ; à droite, une échéance ou une commande. */
export function PanelHeader({ icon, label, labelId, children }: { icon: IconName; label: string; labelId?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pt-3 text-sm text-ink-muted sm:min-h-12 sm:px-7 sm:pt-4">
      <Crossfade id={label}>
        <p id={labelId} className="flex items-center gap-2">
          <Icon name={icon} className="size-4" />
          {label}
        </p>
      </Crossfade>
      {children}
    </div>
  );
}

/** L'échéance d'un pli fermé, à droite de sa première ligne : abrégée sur un écran étroit, et en fondu si elle arrive après coup. */
export function PanelDeadline({ deadline }: { deadline: { long: string; short: string } | null }) {
  return (
    <p aria-hidden={deadline === null || undefined} className={cn("flex items-center gap-2 transition-opacity duration-300 ease-out", deadline === null && "opacity-0")}>
      <Icon name="clock" className="size-4" />
      {deadline === null ? null : (
        <>
          <span className="max-[23rem]:hidden">{deadline.long}</span>
          <span className="min-[23rem]:hidden">{deadline.short}</span>
        </>
      )}
    </p>
  );
}

export interface PanelBodyProps {
  /** Le bruit derrière le contenu, tant qu'il reste quelque chose de chiffré ; null : plus rien à cacher. */
  noise: "calm" | "busy" | null;
  /** La place faite au centre : pour le cachet, ou pour un contenu à lire. */
  hole?: "seal" | "wide";
  /** De 0 à 1 : la part déjà déchiffrée, où le bruit s'est dissipé. */
  cleared?: number;
  /** Assez de bruit pour un panneau agrandi par un long texte. */
  tall?: boolean;
  children: ReactNode;
}

/** Le corps du pli : tout ce que l'en-tête lui laisse, avec le bruit derrière. */
export function PanelBody({ noise, hole = "seal", cleared = 0, tall = false, children }: PanelBodyProps) {
  return (
    <div className="relative grid grow">
      <AnimatePresence initial={false}>
        {noise === null ? null : (
          <m.div
            key="bruit"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.26, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: 0.32, ease: EASE_EXIT } }}
            className="absolute inset-0"
          >
            <Noise
              length={tall ? 1800 : 900}
              activity={noise}
              style={{ "--cleared": cleared } as CSSProperties}
              className={cn(
                "noise-veil absolute inset-0 overflow-hidden px-5 pt-3 pb-5 text-[0.8125rem] leading-[1.6] tracking-[0.04em] text-ink-muted/70 sm:px-7 sm:pb-7",
                hole === "wide" && "[--hole:150%_100%] sm:[--hole:72%_115%]",
              )}
            />
          </m.div>
        )}
      </AnimatePresence>
      {children}
    </div>
  );
}
