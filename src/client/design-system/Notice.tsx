import type { ReactNode } from "react";
import { cn } from "./cn";
import { Collapse } from "./Collapse";
import { Icon } from "./Icon";

/**
 * Message lié à ce qui précède : il glisse en place et il est annoncé aux
 * lecteurs d'écran dès qu'il apparaît.
 */
export function Notice({ message, id, className }: { message: ReactNode | null; id?: string; className?: string }) {
  return (
    <Collapse open={message !== null}>
      <p id={id} role="alert" className={cn("flex items-start gap-2 pt-3 text-sm text-danger-text", className)}>
        <Icon name="alert" className="mt-px size-[1.125rem]" />
        <span>{message}</span>
      </p>
    </Collapse>
  );
}
