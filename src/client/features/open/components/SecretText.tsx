import { type CSSProperties, type ReactNode, type RefObject, useMemo, useState } from "react";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { scramble } from "../../../design-system/glyphs";
import { selectText } from "../../../design-system/select-text";
import { useCopy } from "../../../design-system/use-copy";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";
import { type SecretLine, secretLines } from "../secret-lines";
import { fitText } from "../text-fit";
import { LineBox, SecretLines } from "./SecretLines";

export interface SecretTextProps {
  /** Le texte dans la page, pour le sélectionner. */
  ref: RefObject<HTMLParagraphElement | null>;
  text: string;
  hidden: boolean;
  /** Une seule ligne vient d'être copiée ; ou le navigateur a refusé, et elle est sélectionnée. */
  onLineCopied: () => void;
  onLineRefused: () => void;
}

/** Le texte qui arrive porte les signes que <bdi> posera autour des valeurs : une ligne en arabe ou en hébreu garde son ordre. */
function arrivingText(lines: readonly SecretLine[]): string {
  return lines.map(({ before, value, after }) => `${before}\u2068${value}\u2069${after}`).join("\n");
}

/**
 * Le texte lui-même. Caché, il n'est plus dans la page : du bruit de la même longueur tient sa
 * place, pour que rien ne bouge, et ni une capture, ni une recherche, ni un lecteur d'écran ne
 * peuvent l'y trouver.
 */
export function SecretText({ ref, text, hidden, onLineCopied, onLineRefused }: SecretTextProps) {
  const t = useMessages(openMessages).text;
  const noise = useMemo(() => (hidden ? scramble(Array.from(text)) : null), [hidden, text]);
  const fit = useMemo(() => fitText(text), [text]);
  const lines = useMemo(() => secretLines(text), [text]);
  const { copied, copy } = useCopy();
  // Le texte se déchiffre sous les yeux à l'ouverture seulement : remontré, il est là tout de suite.
  const [arriving, setArriving] = useState(true);
  if (hidden && arriving) setArriving(false);

  async function copyLine(rank: number, value: string, shown: HTMLElement | null): Promise<void> {
    if (await copy(value, rank)) {
      onLineCopied();
      return;
    }
    onLineRefused();
    selectText(shown);
  }

  let content: ReactNode;
  if (lines === null) {
    content = arriving ? (
      <CipherText text={text} mode="decipher" />
    ) : (
      <span translate="no" className="break-words whitespace-pre-wrap">
        {noise ?? text}
      </span>
    );
  } else if (arriving) {
    content = (
      // Le texte arrivé, chaque ligne gagne son bouton.
      <CipherText text={arrivingText(lines)} mode="decipher" onDone={() => setArriving(false)}>
        {lines.map((line, rank) => (
          <LineBox key={rank} line={line} />
        ))}
      </CipherText>
    );
  } else {
    content = <SecretLines lines={lines} noise={noise} copied={copied} onCopy={copyLine} />;
  }

  return (
    // Ligne à ligne, le texte laisse au bout la place des boutons : les icônes tombent sous « Masquer ».
    <div className={cn("@container", lines !== null && "mr-7.5")}>
      <p
        ref={ref}
        tabIndex={-1}
        style={fit === null ? undefined : ({ "--fit": fit.size } as CSSProperties)}
        className={cn(
          "mx-auto w-fit max-w-full font-mono text-[0.9375rem] leading-(--line) text-ink-foreground [--line:calc(1.2em+0.45rem)] outline-none [tab-size:4]",
          fit?.where === "any" && "text-[length:var(--fit)]",
          fit?.where === "wide" && "@min-[30rem]:text-[length:var(--fit)]",
          "transition-opacity duration-200 ease-exit",
          hidden && "opacity-0",
        )}
      >
        {content}
      </p>
      {/* Une seule annonce pour toutes les lignes ; la clé fait redire « Copié » quand une autre suit aussitôt. */}
      {lines === null ? null : (
        <span aria-live="polite" className="sr-only">
          {copied === null ? null : <span key={copied}>{t.copied}</span>}
        </span>
      )}
    </div>
  );
}
