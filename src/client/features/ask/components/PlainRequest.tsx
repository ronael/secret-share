import type { ReactNode } from "react";
import { Column } from "../../../design-system/Column";
import { Heading } from "../../../design-system/Heading";
import { Icon } from "../../../design-system/Icon";
import { useMessages } from "../../../i18n/context";
import { askMessages } from "../messages";
import { RequestSteps } from "./RequestSteps";

/**
 * La page de demande sans script : ce qui va se passer, et pourquoi le bouton manque (`notice`).
 * Comme dans PlainHome, aucun style en ligne, que la CSP refuserait.
 */
export function PlainRequest({ notice }: { notice: ReactNode }) {
  const { start } = useMessages(askMessages);
  return (
    <Column>
      <Heading level={1} lead={start.lead} soft={start.soft} />
      <div className="mt-8 rounded-card bg-card shadow-card sm:mt-10">
        <RequestSteps />
        <p className="flex items-start gap-2 border-t border-border p-4 text-sm text-muted-foreground sm:px-5">
          <Icon name="clock" className="mt-px size-[1.125rem]" />
          {start.note}
        </p>
      </div>
      <div className="mt-6">{notice}</div>
    </Column>
  );
}
