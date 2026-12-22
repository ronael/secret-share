import { AnimatePresence, m } from "motion/react";
import { type CSSProperties, type RefObject, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../../design-system/Button";
import { CipherText } from "../../../design-system/CipherText";
import { cn } from "../../../design-system/cn";
import { scramble } from "../../../design-system/glyphs";
import { Icon } from "../../../design-system/Icon";
import { EXIT, SPRING_SWAP } from "../../../design-system/motion";
import { Panel, PanelBody, PanelHeader } from "../../../design-system/Panel";
import { ScrollArea } from "../../../design-system/ScrollArea";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";
import type { Mask } from "../store";
import { fitText } from "../text-fit";

const FADE = { initial: { opacity: 0 }, animate: { opacity: 1, transition: SPRING_SWAP }, exit: { opacity: 0, transition: EXIT } };

export interface TextPanelProps {
  text: string;
  /** Pourquoi le texte est caché ; null quand il se lit. */
  mask: Mask | null;
  /** Le texte dans la page, pour le sélectionner. */
  textRef: RefObject<HTMLParagraphElement | null>;
  onHide: () => void;
  onShow: () => void;
}

/**
 * Le secret déchiffré, là où se trouvait le cachet. Caché, il n'est plus dans la page :
 * du bruit de la même longueur tient sa place, pour que rien ne bouge, et ni une
 * capture, ni une recherche, ni un lecteur d'écran ne peuvent l'y trouver.
 */
export function TextPanel({ text, mask, textRef, onHide, onShow }: TextPanelProps) {
  const t = useMessages(openMessages);
  const hidden = mask !== null;
  const labelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const reveal = useRef<HTMLButtonElement>(null);
  const decoy = useMemo(() => (hidden ? scramble(Array.from(text)) : null), [hidden, text]);
  const fit = useMemo(() => fitText(text), [text]);
  // Le texte se déchiffre sous les yeux à l'ouverture seulement : remontré, il est là tout de suite.
  const [arriving, setArriving] = useState(true);
  if (hidden && arriving) setArriving(false);

  // Le bouton pressé laisse sa place : le focus suit, au bouton qui remontre ou au texte remontré.
  const wasHidden = useRef(hidden);
  useLayoutEffect(() => {
    if (wasHidden.current === hidden) return;
    wasHidden.current = hidden;
    if (root.current?.contains(document.activeElement)) (hidden ? reveal : textRef).current?.focus({ preventScroll: true });
  }, [hidden, textRef]);

  return (
    <Panel ref={root}>
      <PanelHeader
        icon={hidden ? "eye-off" : "unlock"}
        label={mask === null ? t.decrypted : t.text.hidden[mask]}
        labelId={labelId}
      >
        {/* Sorti du flux : le libellé, plus long une fois le texte caché, ne passe pas à la ligne. */}
        <div className="absolute top-3 right-2 sm:top-4 sm:right-4">
          <AnimatePresence initial={false}>
            {hidden ? null : (
              <m.div key="cacher" variants={FADE} initial="initial" animate="animate" exit="exit">
                <Button variant="inverse-ghost" size="sm" icon="eye-off" onClick={onHide}>
                  <span className="max-[23rem]:sr-only">{t.text.hide}</span>
                </Button>
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </PanelHeader>
      <PanelBody noise={hidden ? "calm" : null} tall>
        <div inert={hidden} className="grid min-w-0 items-center">
          <ScrollArea label={t.text.region} className="max-h-[min(45svh,28rem)] px-5 pt-2 pb-6 sm:px-7 sm:pb-8">
            <div className="@container">
              <p
                ref={textRef}
                tabIndex={-1}
                style={fit === null ? undefined : ({ "--fit": fit.size } as CSSProperties)}
                className={cn(
                  "mx-auto w-fit max-w-full font-mono text-[0.9375rem] leading-[calc(1.2em+0.45rem)] text-ink-foreground outline-none [tab-size:4]",
                  fit?.where === "any" && "text-[length:var(--fit)]",
                  fit?.where === "wide" && "@min-[30rem]:text-[length:var(--fit)]",
                  "transition-opacity duration-200 ease-exit",
                  hidden && "opacity-0",
                )}
              >
                {decoy !== null ? (
                  <span className="break-words whitespace-pre-wrap">{decoy}</span>
                ) : arriving ? (
                  <CipherText text={text} mode="decipher" />
                ) : (
                  <span translate="no" className="break-words whitespace-pre-wrap">
                    {text}
                  </span>
                )}
              </p>
            </div>
          </ScrollArea>
        </div>
        <AnimatePresence initial={false}>
          {hidden ? (
            <m.button
              key="remontrer"
              ref={reveal}
              type="button"
              variants={FADE}
              initial="initial"
              animate="animate"
              exit="exit"
              onClick={onShow}
              aria-describedby={labelId}
              // Tout le pli répond : on revient d'une autre application, le pouce déjà sur l'écran.
              className="group absolute inset-0 grid place-items-center rounded-window pb-4 focus-visible:outline-offset-[-8px]"
            >
              <span className="inline-flex h-11 items-center gap-2 rounded-full bg-ink-raised px-5 text-[0.9375rem] font-medium text-ink-foreground shadow-[inset_0_0_0_1px_var(--ink-border),0_8px_24px_-8px_oklch(0_0_0/0.5)] transition-[background-color,scale] duration-150 ease-out group-hover:bg-[color-mix(in_oklab,var(--ink-foreground)_12%,var(--ink-raised))] group-active:scale-[0.97] motion-reduce:group-active:scale-100">
                <Icon name="eye" className="size-[1.125rem]" />
                {t.text.show}
              </span>
            </m.button>
          ) : null}
        </AnimatePresence>
      </PanelBody>
    </Panel>
  );
}
