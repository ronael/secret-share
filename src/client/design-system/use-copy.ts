import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

/** Le temps de voir que c'est copié. */
const COPIED_MS = 2000;

/**
 * Copie, et retient deux secondes ce qui vient de l'être : son rang, quand il y a plusieurs
 * choses à copier. `copy` répond non si le navigateur refuse : à l'appelant de le dire, et
 * d'aider à copier à la main.
 */
export function useCopy(): { copied: number | null; copy: (text: string, rank?: number) => Promise<boolean> } {
  const [copied, setCopied] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy(text: string, rank = 0): Promise<boolean> {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopied(null);
      return false;
    }
    // Affiché avant de répondre : « Copié » se dit avant le conseil que l'appelant en tire.
    flushSync(() => setCopied(rank));
    timer.current = setTimeout(() => setCopied(null), COPIED_MS);
    return true;
  }

  return { copied, copy };
}
