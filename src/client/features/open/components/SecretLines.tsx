import { AnimatePresence, m } from "motion/react";
import { type ReactNode, type Ref, useMemo, useRef } from "react";
import { cn } from "../../../design-system/cn";
import { DrawnCheck } from "../../../design-system/DrawnCheck";
import { Icon } from "../../../design-system/Icon";
import { FADE } from "../../../design-system/motion";
import { Swap } from "../../../design-system/Swap";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";
import type { SecretLine } from "../secret-lines";

export interface SecretLinesProps {
  lines: readonly SecretLine[];
  /** Le bruit qui prend la place du texte quand il est caché ; null quand il se lit. */
  noise: string | null;
  /** Le rang de la ligne qui vient d'être copiée. */
  copied: number | null;
  /** `shown` : la valeur dans la page, à sélectionner si le navigateur refuse la copie. */
  onCopy: (rank: number, value: string, shown: HTMLElement | null) => void;
}

/** Le secret ligne à ligne : au bout de chacune, un bouton qui n'en copie que la valeur. */
export function SecretLines({ lines, noise, copied, onCopy }: SecretLinesProps) {
  const t = useMessages(openMessages).text;
  const noises = noise?.split("\n");
  const written = lines.filter((line) => line.value !== "");
  return lines.map((line, rank) => (
    <Line
      key={rank}
      line={line}
      noise={noises?.[rank] ?? null}
      end={rank < lines.length - 1 ? "\n" : ""}
      name={line.label === null ? t.copyLine(written.indexOf(line) + 1) : t.copyValue(line.label)}
      copied={copied === rank}
      onCopy={(shown) => onCopy(rank, line.value, shown)}
    />
  ));
}

interface LineBoxProps {
  ref?: Ref<HTMLSpanElement>;
  line: SecretLine;
  /** Une taille imposée, en pixels ; sinon, celle du contenu. */
  size?: { width: number; height: number } | undefined;
  children?: ReactNode;
}

/**
 * La place d'une ligne. Sous le doigt, assez haute pour que deux boutons ne se touchent pas. Elle
 * passe à la ligne sans rien équilibrer : le texte qui arrive et le texte posé se coupent pareil.
 */
export function LineBox({ ref, line, size, children }: LineBoxProps) {
  return (
    <span
      ref={ref}
      dir={line.rightToLeft ? "rtl" : undefined}
      style={size}
      className={cn(
        "block text-wrap break-words whitespace-pre-wrap",
        line.value !== "" && "pointer-coarse:py-[calc((2.75rem-var(--line))/2)]",
        size !== undefined && "max-w-full overflow-clip",
      )}
    >
      {children}
    </span>
  );
}

/**
 * Ce qui sera copié, tant qu'on désigne le bouton, puis le temps de voir que c'est fait : la teinte
 * d'un texte sélectionné. Sans marge intérieure : une ligne qui tient tout juste passerait à la ligne.
 */
const VALUE =
  "rounded-[0.2em] box-decoration-clone transition-[background-color] duration-200 ease-exit " +
  "group-has-[button:is(:focus-visible,:active)]/line:bg-seal/24 [@media(hover:hover)]:group-has-[button:hover]/line:bg-seal/24";

interface LineProps {
  line: SecretLine;
  noise: string | null;
  /** Le retour à la ligne, gardé dans la page : une sélection à la souris copie le texte tel quel. */
  end: string;
  name: string;
  copied: boolean;
  onCopy: (shown: HTMLElement | null) => void;
}

function Line({ line, noise, end, name, copied, onCopy }: LineProps) {
  const box = useRef<HTMLSpanElement>(null);
  const value = useRef<HTMLElement>(null);
  // Le bruit n'a ni la largeur du texte, ni ses retours à la ligne : il en garde la place.
  const size = useMemo(() => {
    if (noise === null || box.current === null) return undefined;
    const { width, height } = box.current.getBoundingClientRect();
    return { width, height };
  }, [noise]);
  return (
    <span translate="no" className="group/line relative block">
      <LineBox ref={box} line={line} size={size}>
        {noise ?? (
          <>
            {/* Déchiffrée claire comme le reste, l'étiquette s'estompe quand les boutons arrivent. */}
            <span className="text-ink-muted transition-colors duration-200 ease-exit starting:text-ink-foreground">{line.before}</span>
            <bdi ref={value} className={cn(VALUE, copied && "bg-seal/24")}>
              {line.value}
            </bdi>
            {line.after}
          </>
        )}
        {end}
      </LineBox>
      <AnimatePresence>
        {noise === null && line.value !== "" ? (
          <m.button
            key="copier"
            type="button"
            variants={FADE}
            initial="initial"
            animate="animate"
            exit="exit"
            aria-label={name}
            title={name}
            onClick={() => onCopy(value.current)}
            className={cn(
              "absolute top-[calc(var(--line)/2)] left-[calc(100%+0.375rem)] grid h-[min(var(--line),2rem)] w-8 -translate-y-1/2 place-items-center rounded-full select-none",
              "pointer-coarse:top-5.5 pointer-coarse:left-full pointer-coarse:size-11",
              "text-ink-muted transition-[background-color,color,scale] duration-150 ease-out hover:bg-[oklch(1_0_0/0.08)] hover:text-ink-foreground",
              "focus-visible:outline-offset-0 active:scale-[0.92] motion-reduce:active:scale-100",
              copied && "text-ink-foreground",
            )}
          >
            <Swap showAlt={copied} main={<Icon name="copy" className="size-4" />} alt={<DrawnCheck drawn={copied} className="size-4" />} />
          </m.button>
        ) : null}
      </AnimatePresence>
    </span>
  );
}
