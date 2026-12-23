import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { AutoHeight } from "./AutoHeight";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";
import { Crossfade } from "./Crossfade";
import { Icon } from "./Icon";
import { selectText } from "./select-text";

export interface GestureProps {
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  body: string;
  /** Pourquoi le geste n'a pas abouti : prend la place du texte, et s'annonce aussitôt. */
  error?: string | null;
  /** Le ou les boutons. */
  children: ReactNode;
}

/** Un geste possible : ce qu'il fait à gauche, son bouton à droite ; l'un sous l'autre sur un téléphone. */
export function Gesture({ title, titleRef, body, error = null, children }: GestureProps) {
  return (
    <div className="flex flex-col gap-4 py-5 text-[0.9375rem] sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="min-w-0 [text-wrap:pretty]">
        <h2 ref={titleRef} tabIndex={titleRef === undefined ? undefined : -1} className="font-medium text-foreground outline-none">
          {title}
        </h2>
        {error === null ? (
          <p className="mt-1 text-muted-foreground">{body}</p>
        ) : (
          <p role="alert" className="mt-1 flex items-start gap-2 text-danger-text">
            <Icon name="alert" className="mt-0.5 size-[1.125rem]" />
            {error}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2 max-sm:*:grow">{children}</div>
    </div>
  );
}

export interface KeepLinkTexts {
  title: string;
  body: string;
  copy: string;
  copied: string;
  copiedAnnouncement: string;
  copyRefused: string;
}

export interface KeepLinkGestureProps {
  link: string;
  texts: KeepLinkTexts;
  /** Sans ce lien, on perdrait quelque chose : son bouton passe devant les autres. */
  emphasis?: boolean;
  onCopied?: () => void;
}

/** Garder de quoi revenir : un lien à soi, qui n'est affiché que si le navigateur refuse de le copier. */
export function KeepLinkGesture({ link, texts, emphasis = false, onCopied }: KeepLinkGestureProps) {
  const [refused, setRefused] = useState(false);
  const linkRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (refused) selectText(linkRef.current);
  }, [refused]);
  return (
    <>
      <Gesture title={texts.title} body={texts.body} error={refused ? texts.copyRefused : null}>
        <CopyButton
          value={() => link}
          label={texts.copy}
          copiedLabel={texts.copied}
          copiedAnnouncement={texts.copiedAnnouncement}
          onCopied={() => {
            setRefused(false);
            onCopied?.();
          }}
          onRefused={() => {
            setRefused(true);
            selectText(linkRef.current);
          }}
          variant={emphasis ? "primary" : "secondary"}
          size="md"
        />
      </Gesture>
      {refused ? (
        <p ref={linkRef} translate="no" className="-mt-1 pb-5 font-mono text-sm leading-[1.65] break-all text-foreground select-all">
          {link}
        </p>
      ) : null}
    </>
  );
}

export interface EraseTexts {
  title: string;
  body: string;
  action: string;
  confirmTitle: string;
  confirmBody: string;
  confirm: string;
  /** Finalement, non. */
  keep: string;
  busy: string;
}

export interface EraseGestureProps {
  texts: EraseTexts;
  /** La page demande de confirmer. */
  confirming: boolean;
  erasing: boolean;
  error: string | null;
  onAsk: () => void;
  onKeep: () => void;
  onErase: () => void;
}

/** Effacer pour de bon : la page demande de confirmer, sur place. */
export function EraseGesture({ texts, confirming, erasing, error, onAsk, onKeep, onErase }: EraseGestureProps) {
  // Le bouton pressé disparaît : le focus suit, sur la question, puis sur le bouton de départ si on renonce.
  const question = useRef<HTMLHeadingElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const shown = useRef(confirming);
  useEffect(() => {
    if (shown.current === confirming) return;
    shown.current = confirming;
    (confirming ? question : start).current?.focus({ preventScroll: true });
  }, [confirming]);

  return (
    <AutoHeight>
      <Crossfade id={confirming ? "confirmer" : "proposer"}>
        {confirming ? (
          <Gesture title={texts.confirmTitle} titleRef={question} body={texts.confirmBody} error={error}>
            <Button variant="ghost" onClick={onKeep} disabled={erasing}>
              {texts.keep}
            </Button>
            <Button onClick={onErase} busy={erasing} busyLabel={texts.busy}>
              {texts.confirm}
            </Button>
          </Gesture>
        ) : (
          <Gesture title={texts.title} body={texts.body}>
            <Button ref={start} variant="secondary" icon="trash" onClick={onAsk}>
              {texts.action}
            </Button>
          </Gesture>
        )}
      </Crossfade>
    </AutoHeight>
  );
}
