import type { Ref } from "react";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./Button";
import { DrawnCheck } from "./DrawnCheck";
import { Icon } from "./Icon";
import { Swap } from "./Swap";
import { useCopy } from "./use-copy";

export interface CopyButtonProps {
  /** Texte à copier, lu au moment du clic. */
  value: () => string;
  label: string;
  /** Le libellé une fois copié (« Copié ») : le design system ne porte aucun texte. */
  copiedLabel: string;
  /** Phrase annoncée aux lecteurs d'écran une fois copié. */
  copiedAnnouncement: string;
  /** Appelé après une copie réussie, pour la suite du geste (un conseil, par exemple). */
  onCopied?: () => void;
  /** Le navigateur a refusé : à l'appelant de le dire, et d'aider à copier à la main. */
  onRefused: () => void;
  /** Sur un petit téléphone, l'icône seule ; le libellé reste pour les lecteurs d'écran. */
  shrinks?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Copie et le confirme : le libellé passe à « Copié », précédé d'une coche qui se trace,
 * puis tout revient au bout de deux secondes. Chaque face reste centrée d'un seul bloc.
 */
export function CopyButton({
  value,
  label,
  copiedLabel,
  copiedAnnouncement,
  onCopied,
  onRefused,
  shrinks = false,
  variant = "primary",
  size = "lg",
  className,
  ref,
}: CopyButtonProps) {
  const { copied: rank, copy } = useCopy();
  const copied = rank !== null;

  const iconSize = size === "lg" ? "size-5" : "size-[1.125rem]";
  const labelClass = shrinks ? "max-[24rem]:sr-only" : undefined;
  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={async () => {
          if (await copy(value())) onCopied?.();
          else onRefused();
        }}
        className={buttonClass(variant, size, className)}
      >
        <Swap
          showAlt={copied}
          main={
            <>
              <Icon name="copy" className={iconSize} />
              <span className={labelClass}>{label}</span>
            </>
          }
          alt={
            <>
              <DrawnCheck drawn={copied} className={iconSize} />
              <span className={labelClass}>{copiedLabel}</span>
            </>
          }
        />
      </button>
      {/* Hors du bouton : l'annonce ne se mêle pas à son nom. */}
      <span aria-live="polite" className="sr-only">
        {copied ? copiedAnnouncement : ""}
      </span>
    </>
  );
}
