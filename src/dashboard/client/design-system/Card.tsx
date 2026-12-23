import { type ReactNode, useId } from "react";
import { cn } from "../../../client/design-system/cn";

export interface CardProps {
  readonly title: string;
  /** Une phrase sous le titre. */
  readonly lead?: ReactNode;
  /** Une commande, à droite du titre. */
  readonly aside?: ReactNode;
  /** Le titre à gauche et le contenu à droite, quand la carte prend toute la largeur. */
  readonly split?: boolean;
  readonly children?: ReactNode;
  readonly className?: string | undefined;
}

/** Une partie du tableau : une carte et son titre. */
export function Card({ title, lead, aside, split = false, children, className }: CardProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("@container rounded-card bg-card p-5 shadow-card sm:p-7", className)}>
      <div className={cn("flex h-full flex-col", split && "@3xl:grid @3xl:grid-cols-2 @3xl:gap-x-14")}>
        <div>
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <h2 id={id} className="text-card-title">
              {title}
            </h2>
            {aside}
          </div>
          {lead === undefined ? null : <p className="mt-1 max-w-[34rem] text-muted-foreground">{lead}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}
