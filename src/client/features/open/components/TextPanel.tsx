import { AnimatePresence, m } from "motion/react";
import { type RefObject, useId, useLayoutEffect, useRef } from "react";
import { Button } from "../../../design-system/Button";
import { Icon } from "../../../design-system/Icon";
import { FADE } from "../../../design-system/motion";
import { Panel, PanelBody, PanelHeader } from "../../../design-system/Panel";
import { ScrollArea } from "../../../design-system/ScrollArea";
import { useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";
import type { Mask } from "../store";
import { SecretText } from "./SecretText";

export interface TextPanelProps {
  text: string;
  /** Pourquoi le texte est caché ; null quand il se lit. */
  mask: Mask | null;
  /** Le texte dans la page, pour le sélectionner. */
  textRef: RefObject<HTMLParagraphElement | null>;
  onHide: () => void;
  onShow: () => void;
  onLineCopied: () => void;
  onLineRefused: () => void;
}

/** Le secret déchiffré, là où se trouvait le cachet ; on peut le masquer, et le remontrer. */
export function TextPanel({ text, mask, textRef, onHide, onShow, onLineCopied, onLineRefused }: TextPanelProps) {
  const t = useMessages(openMessages);
  const hidden = mask !== null;
  // Un nom par libellé : celui qui s'efface ne décrit plus le bouton.
  const labelId = `${useId()}${mask ?? ""}`;
  const root = useRef<HTMLDivElement>(null);
  const reveal = useRef<HTMLButtonElement>(null);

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
        {/* Sorti du flux : le libellé, plus long une fois le texte caché, ne passe pas à la ligne. Et devant le texte, qui prendrait le bas du bouton. */}
        <div className="absolute top-3 right-2 z-10 sm:top-4 sm:right-4">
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
          <ScrollArea label={t.text.region} className="max-h-[min(45svh,28rem)] scroll-pt-8 scroll-pb-12 px-5 pt-2 pb-6 sm:px-7 sm:pb-8">
            <SecretText ref={textRef} text={text} hidden={hidden} onLineCopied={onLineCopied} onLineRefused={onLineRefused} />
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
