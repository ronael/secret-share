import { useEffect } from "react";

/** Appelle `onReturn` quand la page revient à l'écran : onglet retrouvé, écran déverrouillé. */
export function useReturn(onReturn: () => void): void {
  useEffect(() => {
    const check = () => {
      if (!document.hidden) onReturn();
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [onReturn]);
}
