import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** Une ligne de rappel, dans une `<dl>`, comme celles des réglages : ce que c'est à gauche, la valeur à droite. */
export function Detail({ icon, term, children }: { icon: IconName; term: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-6 py-2 text-[0.9375rem]">
      <dt className="flex shrink-0 items-center gap-2 text-muted-foreground">
        <Icon name={icon} className="size-[1.125rem]" />
        {term}
      </dt>
      <dd className="min-w-0 text-right font-medium text-balance">{children}</dd>
    </div>
  );
}
