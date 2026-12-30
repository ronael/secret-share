import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "./cn";
import { Icon } from "./Icon";

export interface RemoveButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type" | "title"> {
  ref?: Ref<HTMLButtonElement> | undefined;
  /** Ce que la croix retire. */
  label: string;
}

/** La croix qui retire un fichier, dans le coin de la zone ou au bout de sa ligne. Sous le doigt, 44 px de côté. */
export function RemoveButton({ label, className, ...rest }: RemoveButtonProps) {
  return (
    <button
      type="button"
      // Son nom et sa bulle à la fois : dit par « aria-label » en plus, il se lisait deux fois.
      title={label}
      // La bulle nomme souvent un fichier : la traduction du navigateur l'enverrait à un service en ligne.
      translate="no"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground pointer-coarse:size-11",
        "transition-[background-color,color,scale,opacity] duration-150 ease-out hover:bg-raised hover:text-foreground active:scale-[0.92] disabled:opacity-0 motion-reduce:active:scale-100",
        className,
      )}
      {...rest}
    >
      <Icon name="close" className="size-[1.125rem]" />
    </button>
  );
}
