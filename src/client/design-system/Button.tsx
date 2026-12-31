import type { AnchorHTMLAttributes, ButtonHTMLAttributes, CSSProperties, ReactNode, Ref } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";
import { Swap } from "./Swap";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "inverse" | "inverse-soft" | "inverse-ghost" | "track";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "relative isolate inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full font-medium tracking-[-0.011em] " +
  "transition-[background-color,color,box-shadow,scale,opacity] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 " +
  "disabled:opacity-45 disabled:active:scale-100";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-primary-hover",
  secondary: "bg-raised text-foreground shadow-raised hover:bg-muted",
  ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
  // Sur une surface d'encre (le pli).
  inverse: "bg-ink-foreground text-ink hover:bg-[color-mix(in_oklab,var(--ink-foreground)_86%,var(--ink))]",
  "inverse-soft":
    "bg-[oklch(1_0_0/0.07)] text-ink-foreground shadow-[inset_0_0_0_1px_var(--ink-border)] hover:bg-[oklch(1_0_0/0.12)]",
  "inverse-ghost": "text-ink-muted hover:bg-[oklch(1_0_0/0.08)] hover:text-ink-foreground",
  // Le fond d'une jauge (ProgressButton) : la couleur pleine la remplit par-dessus.
  track: "bg-muted text-foreground shadow-raised",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "touch-target h-8 gap-1.5 px-3 text-sm",
  md: "touch-target h-10 gap-2 px-4 text-[0.9375rem]",
  lg: "h-12 gap-2 px-6 text-base",
};

const ICON_SIZES: Record<ButtonSize, string> = { sm: "size-4", md: "size-[1.125rem]", lg: "size-5" };

export function buttonClass(variant: ButtonVariant, size: ButtonSize, className?: string): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

interface Look {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName | undefined;
  iconEnd?: IconName | undefined;
  children: ReactNode;
}

function Face({ icon, iconEnd, size, children }: Pick<Look, "icon" | "iconEnd" | "children"> & { size: ButtonSize }) {
  return (
    <>
      {icon ? <Icon name={icon} className={ICON_SIZES[size]} /> : null}
      <span>{children}</span>
      {iconEnd ? <Icon name={iconEnd} className={ICON_SIZES[size]} /> : null}
    </>
  );
}

export interface ButtonProps extends Look, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  ref?: Ref<HTMLButtonElement>;
  /** Action en cours : l'indicateur et `busyLabel` remplacent le contenu. Le bouton reste focalisable. */
  busy?: boolean;
  busyLabel?: string | undefined;
}

export function Button({
  variant = "primary",
  size = "md",
  icon,
  iconEnd,
  busy = false,
  busyLabel,
  className,
  children,
  type = "button",
  onClick,
  ref,
  ...rest
}: ButtonProps) {
  const face = (
    <Face icon={icon} iconEnd={iconEnd} size={size}>
      {children}
    </Face>
  );
  return (
    <button
      ref={ref}
      type={type}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={buttonClass(variant, size, cn(busy && "active:scale-100", className))}
      {...rest}
    >
      {busyLabel === undefined ? (
        face
      ) : (
        <Swap
          showAlt={busy}
          main={face}
          alt={
            <>
              <Spinner />
              <span>{busyLabel}</span>
            </>
          }
        />
      )}
    </button>
  );
}

export type ButtonLinkProps = Look & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children">;

export function ButtonLink({ variant = "primary", size = "md", icon, iconEnd, className, children, ...rest }: ButtonLinkProps) {
  return (
    <a className={buttonClass(variant, size, className)} {...rest}>
      <Face icon={icon} iconEnd={iconEnd} size={size}>
        {children}
      </Face>
    </a>
  );
}

export interface ProgressButtonProps extends ButtonProps {
  /** Avancement de 0 à 1 ; null quand la durée est inconnue (indicateur seul). */
  progress: number | null;
  /** Avancement en texte, déjà mis en forme : « 42 % ». */
  progressLabel?: string | undefined;
}

/**
 * Bouton qui devient sa propre barre de progression : la couleur gagne la
 * pastille de gauche à droite, et le libellé passe en clair là où elle est passée.
 * Un lecteur d'écran suit une vraie barre de progression, posée à côté du bouton.
 */
export function ProgressButton({
  progress,
  progressLabel,
  busy = false,
  busyLabel,
  size = "lg",
  variant = "primary",
  icon,
  className,
  children,
  ...rest
}: ProgressButtonProps) {
  const filling = busy && progress !== null;
  const busyFace = (
    <span className="inline-flex items-center gap-2">
      {filling ? null : <Spinner />}
      <span>{busyLabel}</span>
      {/* Le nom du bouton ne change pas à chaque pour cent : un lecteur d'écran le redirait sans fin. */}
      {filling ? (
        <span aria-hidden="true" className="w-[4.5ch] text-left tabular-nums">
          {progressLabel}
        </span>
      ) : null}
    </span>
  );
  const ratio = Math.min(Math.max(progress ?? 0, 0), 1);
  const style = { "--progress": String(ratio) } as CSSProperties;
  return (
    <>
      <Button
        {...rest}
        size={size}
        // Pendant le remplissage, le fond est la jauge vide : une seule couleur de fond, sans conflit de classes.
        variant={filling ? "track" : variant}
        busy={busy}
        busyLabel={undefined}
        aria-busy={busy || undefined}
        style={style}
        className={className}
      >
        <Swap
          showAlt={busy}
          main={
            <span className="inline-flex items-center gap-2">
              {icon ? <Icon name={icon} className={ICON_SIZES[size]} /> : null}
              <span>{children}</span>
            </span>
          }
          alt={busyFace}
        />
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 grid place-items-center rounded-full bg-primary text-primary-foreground",
            "transition-[clip-path,opacity] duration-500 ease-out [clip-path:inset(0_calc((1_-_var(--progress))_*_100%)_0_0)]",
            // Au repos, elle cache une roue d'attente que personne ne voit : elle ne tourne pas pour rien, comme dans `Swap`.
            filling ? "opacity-100" : "opacity-0 [&_*]:[animation-play-state:paused]",
          )}
        >
          {busyFace}
        </span>
      </Button>
      {filling ? (
        <span
          role="progressbar"
          aria-label={busyLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuetext={progressLabel}
          className="sr-only"
        />
      ) : null}
    </>
  );
}
