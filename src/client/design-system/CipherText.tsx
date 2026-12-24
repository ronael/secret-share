import { useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { randomFractions, randomGlyphs, scramble, UNSEEN } from "./glyphs";

/** Au-delà, la fin du texte apparaît d'un coup : le mouvement reste fluide. */
const ANIMATED_CHARS = 1200;
const FRAME_MS = 42;

export interface CipherTextProps {
  text: string;
  /**
   * decipher : du bruit au texte, caractère par caractère, de gauche à droite.
   * encipher : du texte au bruit, dans le même sens.
   */
  mode: "decipher" | "encipher";
  /** Appelé quand le mouvement est fini (tout de suite si le mouvement est réduit). */
  onDone?: (() => void) | undefined;
  /** Sur une seule ligne, que son conteneur coupe si elle est trop longue. */
  oneLine?: boolean;
  /** Une boîte vide par ligne, quand chacune a sa place : le texte s'écrit dedans. */
  children?: ReactNode;
}

/**
 * Le bruit n'a ni la largeur du texte, ni ses retours à la ligne : tant qu'il en reste, chaque ligne
 * tient la place de son texte. Rend de quoi la libérer.
 */
function holdPlaces(boxes: readonly HTMLElement[]): () => void {
  for (const box of boxes) {
    const { width, height } = getComputedStyle(box);
    // Un pixel de plus : la ligne la plus longue tient tout juste, un arrondi la couperait.
    Object.assign(box.style, { minWidth: width, maxWidth: `calc(${width} + 1px)`, height, overflow: "clip" });
  }
  return () => {
    for (const box of boxes) Object.assign(box.style, { minWidth: "", maxWidth: "", height: "", overflow: "" });
  };
}

/**
 * Le geste du site : un texte qui se chiffre ou se déchiffre sous les yeux.
 * Le texte affiché change image par image ; les lecteurs d'écran, eux, ne
 * lisent que le résultat. Il n'est pas à traduire : la traduction du navigateur
 * enverrait le secret à un service en ligne.
 */
export function CipherText({ text, mode, onDone, oneLine = false, children }: CipherTextProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion() ?? false;
  const [settled, setSettled] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const boxes = Array.from(element.querySelectorAll<HTMLElement>(":scope > *"));
    const write = (shown: string) => {
      if (boxes.length === 0) {
        element.textContent = shown;
        return;
      }
      // Chaque ligne garde son retour à la ligne : une ligne vide tient sa place.
      const lines = shown.split(/(?<=\n)/);
      for (const [index, box] of boxes.entries()) box.textContent = lines[index] ?? "";
    };
    const chars = Array.from(text);
    const final = mode === "decipher" ? text : scramble(chars);
    setSettled(false);
    if (reduce || chars.length === 0) {
      write(final);
      setSettled(true);
      done.current?.();
      return;
    }

    // Écrit le temps d'être mesuré, sans jamais être peint.
    write(final);
    const freePlaces = holdPlaces(boxes);
    const head = chars.slice(0, ANIMATED_CHARS);
    const total = mode === "decipher" ? Math.min(1100, Math.max(620, 420 + head.length * 9)) : 640;
    // Chaque caractère bascule à son heure : une vague de gauche à droite, un peu irrégulière.
    const jitter = randomFractions(head.length);
    const turnAt = head.map((_, i) => (i / Math.max(head.length, 1)) * total * 0.62 + (jitter[i] ?? 0) * total * 0.38);
    const start = performance.now();
    let last = 0;
    let frame = 0;

    const draw = (now: number) => {
      const elapsed = now - start;
      if (elapsed >= total) {
        write(final);
        freePlaces();
        setSettled(true);
        done.current?.();
        return;
      }
      if (now - last >= FRAME_MS) {
        last = now;
        const noise = randomGlyphs(head.length);
        let out = "";
        for (let i = 0; i < head.length; i++) {
          const char = head[i] ?? "";
          const turned = elapsed >= (turnAt[i] ?? 0);
          const showPlain = mode === "decipher" ? turned : !turned;
          out += UNSEEN.test(char) || showPlain ? char : (noise[i] ?? "");
        }
        write(out);
      }
      frame = requestAnimationFrame(draw);
    };
    write(mode === "decipher" ? scramble(head) : head.join(""));
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      freePlaces();
    };
  }, [text, mode, reduce]);

  return (
    <>
      {mode === "decipher" && !settled ? (
        <span translate="no" className="sr-only">
          {text}
        </span>
      ) : null}
      <span
        ref={ref}
        translate="no"
        aria-hidden={mode === "encipher" || !settled ? true : undefined}
        className={oneLine ? "whitespace-pre" : "break-words whitespace-pre-wrap"}
      >
        {children}
      </span>
    </>
  );
}
