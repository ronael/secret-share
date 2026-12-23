import { Button } from "../../../client/design-system/Button";
import { cn } from "../../../client/design-system/cn";
import { Icon } from "../../../client/design-system/Icon";

export interface UnavailableProps {
  /** Ce qui manque, puis pourquoi. */
  readonly message: string;
  readonly reason: string;
  /** De quoi redemander ; absent quand cela ne servirait à rien. */
  readonly retry?: { readonly label: string; readonly busy: boolean; readonly onRetry: () => void } | undefined;
  readonly tone?: "paper" | "ink";
  readonly className?: string;
}

/** À la place d'une partie qui n'a jamais reçu ses données : ce qui s'est passé, et de quoi réessayer. */
export function Unavailable({ message, reason, retry, tone = "paper", className }: UnavailableProps) {
  const ink = tone === "ink";
  return (
    <div className={cn("flex flex-col items-start gap-4 py-2", className)}>
      <p className="flex items-start gap-2.5">
        <Icon name="alert" className={cn("mt-0.5", ink ? "text-ink-danger" : "text-danger-text")} />
        <span>
          <span className="block font-medium">{message}</span>
          <span className={cn("block text-sm", ink ? "text-ink-muted" : "text-muted-foreground")}>{reason}</span>
        </span>
      </p>
      {retry === undefined ? null : (
        <Button variant={ink ? "inverse-soft" : "secondary"} size="sm" icon="retry" busy={retry.busy} busyLabel={retry.label} onClick={retry.onRetry}>
          {retry.label}
        </Button>
      )}
    </div>
  );
}
