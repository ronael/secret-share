import type { HTMLAttributes, Ref } from "react";
import { cn } from "../../../design-system/cn";
import { Icon } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";

/** Le cadre d'un essai : ce qu'on y fait, et le rappel que rien ne quitte la page. */
export function TrialWindow({ className, children, ...rest }: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> | undefined }) {
  const { demo } = useMessages(landingMessages);
  return (
    <div className={cn("rounded-window p-1.5", className)} {...rest}>
      <div className="flex items-center justify-between gap-4 px-3.5 pt-2.5 pb-3">
        <p className="text-sm font-medium">{demo.title}</p>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Icon name="shield" className="size-4" />
          {demo.nothingSent}
        </p>
      </div>
      {children}
    </div>
  );
}
