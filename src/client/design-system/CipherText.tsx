import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { randomFractions, randomGlyphs, scramble } from "./glyphs";

/** Au-delà, la fin du texte apparaît d'un coup : le mouvement reste fluide. */
const ANIMATED_CHARS = 1200;
const FRAME_MS = 42;
const SPACE = /\s/;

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
}

/**
 * Le geste du site : un texte qui se chiffre ou se déchiffre sous les yeux.
 * Le texte affiché change image par image ; les lecteurs d'écran, eux, ne
 * lisent que le résultat. Il n'est pas à traduire : la traduction du navigateur
 * enverrait le secret à un service en ligne.
 */
export function CipherText({ text, mode, onDone, oneLine = false }: CipherTextProps) {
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
    const chars = Array.from(text);
    const final = mode === "decipher" ? text : scramble(chars);
    setSettled(false);
    if (reduce || chars.length === 0) {
      element.textContent = final;
      setSettled(true);
      done.current?.();
      return;
    }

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
        element.textContent = final;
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
          out += SPACE.test(char) || showPlain ? char : (noise[i] ?? "");
        }
        element.textContent = out;
      }
      frame = requestAnimationFrame(draw);
    };
    element.textContent = mode === "decipher" ? scramble(head) : head.join("");
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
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
      />
    </>
  );
}
