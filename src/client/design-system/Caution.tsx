import type { ReactNode } from "react";
import { cn } from "./cn";
import { Icon } from "./Icon";

export interface CautionProps {
  title: string;
  body: string;
  /** Le geste qui met à l'abri, sous le texte. */
  action?: ReactNode;
  className?: string;
}

/** Ce qu'il faut se demander avant d'aller plus loin. Rien n'a échoué : ni couleur, ni cadre, ni annonce. */
export function Caution({ title, body, action, className }: CautionProps) {
  return (
    <div className={cn("flex gap-3.5", className)}>
      <Icon name="shield" className="mt-0.5 text-foreground" />
      <div className="min-w-0 text-[0.9375rem] [text-wrap:pretty]">
        <h2 className="font-medium">{title}</h2>
        <p className="mt-1 text-muted-foreground">{body}</p>
        {action === undefined ? null : <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
