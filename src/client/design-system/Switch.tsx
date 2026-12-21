import { cn } from "./cn";

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  "aria-describedby"?: string;
}

/** Interrupteur. À placer dans un <label> qui lui donne son nom. */
export function Switch({ checked, onChange, disabled = false, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "group touch-target relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5",
        "transition-[background-color,box-shadow] duration-200 ease-out disabled:opacity-50",
        checked ? "bg-primary" : "bg-muted shadow-[inset_0_0_0_1px_var(--border-strong)]",
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-6 rounded-full bg-raised shadow-[0_1px_2px_hsl(var(--shadow-tint)/0.2),0_0_0_0.5px_hsl(var(--shadow-tint)/0.08)]",
          "transition-[translate,scale,background-color] duration-200 ease-out group-active:scale-x-110 motion-reduce:transition-[background-color]",
          // En sombre, le curseur contraste toujours avec sa piste : clair sur la piste éteinte, sombre sur l'allumée.
          checked ? "translate-x-5 origin-right dark:bg-background" : "translate-x-0 origin-left dark:bg-foreground/80",
        )}
      />
    </button>
  );
}
