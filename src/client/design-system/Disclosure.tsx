import { type ReactNode, useId, useState } from "react";
import { cn } from "./cn";
import { Collapse } from "./Collapse";
import { Icon } from "./Icon";

/** Une question que peu se posent : sa réponse se déplie juste en dessous. */
export function Disclosure({ question, children }: { question: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="touch-target relative -mx-1 inline-flex items-center gap-1.5 rounded-sm px-1 text-left text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground aria-expanded:text-foreground"
      >
        {question}
        <Icon name="chevron" className={cn("size-4 transition-transform duration-200 ease-out motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <div id={id}>
        <Collapse open={open}>{children}</Collapse>
      </div>
    </>
  );
}
