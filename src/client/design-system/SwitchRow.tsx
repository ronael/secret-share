import { type ReactNode, useId } from "react";
import { cn } from "./cn";
import { Collapse } from "./Collapse";
import { Switch } from "./Switch";

export interface SwitchRowProps {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Un filet le sépare du réglage du dessus. */
  divided?: boolean;
  /** Ce qui se règle une fois l'interrupteur allumé. */
  children?: ReactNode;
}

/** Un réglage qu'on allume ou qu'on éteint : son nom, ce qu'il change, et ce qui se déplie dessous. */
export function SwitchRow({ label, hint, checked, onChange, disabled = false, divided = false, children }: SwitchRowProps) {
  const id = useId();
  const hintId = `${id}-aide`;
  return (
    <div className={cn("py-3", divided && "border-t border-border")}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <label htmlFor={id} className="text-[0.9375rem] font-medium">
            {label}
          </label>
          <p id={hintId} className="text-sm text-muted-foreground">
            {hint}
          </p>
        </div>
        <Switch id={id} checked={checked} onChange={onChange} disabled={disabled} aria-describedby={hintId} />
      </div>
      {children === undefined ? null : (
        <Collapse open={checked}>
          <div className="pt-3 pb-1">{children}</div>
        </Collapse>
      )}
    </div>
  );
}
