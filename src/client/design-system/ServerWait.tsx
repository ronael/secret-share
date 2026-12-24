import { ActionBar, BAR_ACTION } from "./ActionBar";
import { Button } from "./Button";
import { Heading } from "./Heading";
import { Spinner } from "./Spinner";

/** La première réponse du serveur tarde. Rapide, elle n'a pas besoin d'être annoncée. */
export function ServerChecking({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner />
      {label}
    </p>
  );
}

export interface ServerUnreachableProps {
  id: string;
  lead: string;
  soft: string;
  /** Pourquoi, et quoi faire. */
  problem: string;
  retry: string;
  checking: string;
  busy: boolean;
  /** Prendre le focus : un lecteur d'écran annonce alors le nouvel état. */
  announce: boolean;
  onRetry: () => void;
}

/** Le serveur n'a jamais répondu : pas de pli à montrer, on ne sait pas où il en est. */
export function ServerUnreachable({ id, lead, soft, problem, retry, checking, busy, announce, onRetry }: ServerUnreachableProps) {
  return (
    <section aria-labelledby={id}>
      <Heading id={id} lead={lead} soft={soft} focusOnMount={announce} />
      {/* Pendant un nouvel essai, la phrase reste, sans plus alerter ; s'il échoue aussi, elle s'annonce de nouveau. */}
      <ActionBar note={problem} noteIcon="alert" error={busy ? null : problem} className="mt-8 sm:mt-10">
        <Button size="lg" icon="retry" onClick={onRetry} busy={busy} busyLabel={checking} className={BAR_ACTION}>
          {retry}
        </Button>
      </ActionBar>
    </section>
  );
}
