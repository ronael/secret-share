import { type Ref, type TextareaHTMLAttributes, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { cn } from "./cn";
import { fadeClass, useScrollEdges } from "./use-scroll-edges";

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> {
  value: string;
  onValueChange: (value: string) => void;
  ref?: Ref<HTMLTextAreaElement>;
}

/** Zone de texte qui grandit avec son contenu, jusqu'à la hauteur maximale de sa classe (`max-h-…`), puis défile. */
export function TextArea({ value, onValueChange, className, ref: outer, ...rest }: TextAreaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(outer, () => ref.current as HTMLTextAreaElement, []);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
    element.style.overflowY = element.scrollHeight > element.clientHeight ? "auto" : "hidden";
  }, [value]);
  const edges = useScrollEdges(ref, undefined, value);
  return <textarea ref={ref} value={value} onChange={(event) => onValueChange(event.target.value)} className={cn(fadeClass(edges), className)} {...rest} />;
}
