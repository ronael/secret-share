import { type RefObject, useEffect, useRef } from "react";
import { type IncomingFiles, pastedFilesFrom } from "../incoming-files";

/**
 * Coller des fichiers ou une capture d'écran, où que soit le focus dans `root`, et même s'il
 * n'est nulle part : après un clic sur la page, il n'y a pas de champ où coller.
 */
export function usePastedFiles(root: RefObject<HTMLElement | null>, enabled: boolean, onFiles: (incoming: IncomingFiles) => void): void {
  const take = useRef(onFiles);
  useEffect(() => {
    take.current = onFiles;
  }, [onFiles]);

  useEffect(() => {
    if (!enabled) return;
    const paste = (event: ClipboardEvent) => {
      const { target, clipboardData } = event;
      const ours = target === document.body || (target instanceof Node && root.current?.contains(target) === true);
      if (!ours || clipboardData === null) return;
      const incoming = pastedFilesFrom(clipboardData);
      if (incoming === null) return;
      event.preventDefault();
      take.current(incoming);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [root, enabled]);
}
