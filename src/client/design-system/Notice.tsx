import type { ReactNode } from "react";
import { cn } from "./cn";
import { Collapse } from "./Collapse";
import { Icon } from "./Icon";

export interface NoticeProps {
  message: string | null;
  /** Le message nomme un fichier : la traduction du navigateur l'enverrait à un service en ligne. */
  namesFile?: boolean;
  id?: string;
  /** Un geste qui règle le problème, à la suite du message. */
  action?: ReactNode;
  className?: string;
}

/**
 * Message lié à ce qui précède : il glisse en place et il est annoncé aux
 * lecteurs d'écran dès qu'il apparaît.
 */
export function Notice({ message, namesFile = false, id, action, className }: NoticeProps) {
  return (
    <Collapse open={message !== null}>
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 text-sm", className)}>
        <p id={id} role="alert" translate={namesFile ? "no" : undefined} className="flex items-start gap-2 text-danger-text">
          <Icon name="alert" className="mt-px size-[1.125rem]" />
          {message}
        </p>
        {action}
      </div>
    </Collapse>
  );
}
