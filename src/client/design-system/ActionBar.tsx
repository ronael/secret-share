import type { ReactNode } from "react";
import { AutoHeight } from "./AutoHeight";
import { cn } from "./cn";
import { Crossfade } from "./Crossfade";
import { Icon, type IconName } from "./Icon";
import { useArrivals } from "./use-arrivals";

/** Le bouton d'une barre : toute la largeur sur téléphone, et partout ailleurs la même d'une étape à l'autre. */
export const BAR_ACTION = "max-sm:w-full sm:min-w-56";

export interface ActionBarProps {
  /** La phrase à lire avant de presser le bouton. */
  note: string;
  noteIcon?: IconName;
  /** La phrase répond à ce qu'on vient de faire (« N'ouvrez pas le lien pour l'essayer ») : un lecteur d'écran la dit aussi. */
  spoken?: boolean;
  /** Ce qui empêche d'avancer : prend la place de la phrase, là où l'on regarde déjà, et s'annonce aussitôt. */
  error?: string | null;
  /** Une commande, le temps d'une opération, à la place de la phrase (« Annuler »). */
  aside?: ReactNode;
  /** Change quand un autre bouton remplace celui-ci. */
  actionId?: string;
  /** Le bouton. */
  children: ReactNode;
  className?: string;
  /** La place réservée à la phrase, quand elle change de longueur et que le bouton ne doit pas bouger. */
  noteClassName?: string;
}

/**
 * Le bas d'un écran : ce qu'il faut savoir, puis le bouton. Côte à côte sur un grand
 * écran, l'un sous l'autre sur un téléphone, toujours dans l'ordre de la lecture.
 */
export function ActionBar({
  note,
  noteIcon,
  spoken = false,
  error = null,
  aside = null,
  actionId = "action",
  children,
  className,
  noteClassName,
}: ActionBarProps) {
  const arrivals = useArrivals(error !== null);
  const said = error === null ? note : `${arrivals} ${error}`;
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8", className)}>
      <div aria-live={spoken && error === null ? "polite" : undefined} className={cn("min-w-0", noteClassName)}>
        <AutoHeight>
          <Crossfade id={aside === null ? said : "commande"} className="items-center" faceClassName="grid content-center">
            {aside !== null ? (
              aside
            ) : error !== null ? (
              <p role="alert" className="flex items-start gap-2 text-sm text-danger-text">
                <Icon name="alert" className="mt-px size-[1.125rem]" />
                {error}
              </p>
            ) : (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                {noteIcon === undefined ? null : <Icon name={noteIcon} className="mt-px size-[1.125rem]" />}
                {note}
              </p>
            )}
          </Crossfade>
        </AutoHeight>
      </div>
      <Crossfade id={actionId} className="shrink-0">
        {children}
      </Crossfade>
    </div>
  );
}
