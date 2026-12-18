import { type Ref, type TextareaHTMLAttributes, useImperativeHandle, useLayoutEffect, useRef } from "react";

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> {
  value: string;
  onValueChange: (value: string) => void;
  /** Hauteur maximale avant de défiler, en pixels. */
  maxHeight?: number;
  ref?: Ref<HTMLTextAreaElement>;
}

/** Zone de texte qui grandit avec son contenu, puis défile. */
export function TextArea({ value, onValueChange, maxHeight = 420, ref: outer, ...rest }: TextAreaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(outer, () => ref.current as HTMLTextAreaElement, []);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    element.style.height = "auto";
    const next = Math.min(element.scrollHeight, maxHeight);
    element.style.height = `${next}px`;
    element.style.overflowY = element.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [value, maxHeight]);
  return <textarea ref={ref} value={value} onChange={(event) => onValueChange(event.target.value)} {...rest} />;
}
