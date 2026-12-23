import { useEffect, useRef } from "react";

/**
 * La dernière valeur que cet écran sait montrer. Quand un autre prend sa suite, il s'efface tel
 * qu'il était, sans changer sous les yeux de qui le regarde partir. `shows` ne change jamais.
 */
export function useLast<T, Shown extends T>(value: T, shows: (value: T) => value is Shown, first: Shown): Shown {
  const last = useRef(first);
  useEffect(() => {
    if (shows(value)) last.current = value;
  }, [value, shows]);
  return shows(value) ? value : last.current;
}
