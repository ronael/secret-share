import { useId, useRef, useState } from "react";
import { Button } from "./Button";
import { Collapse } from "./Collapse";
import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";
import { QrCode } from "./QrCode";
import { selectText } from "./select-text";
import { Slab } from "./Slab";

/** Ce qu'est devenu le lien : copié ou partagé, ou la copie a été refusée. */
export type LinkOutcome = "done" | "refused";

export interface LinkSlabTexts {
  label: string;
  qr: string;
  qrLabel: string;
  qrHint: string;
  copy: string;
  copied: string;
  copiedAnnouncement: string;
  share: string;
}

export interface LinkSlabProps {
  link: string;
  texts: LinkSlabTexts;
  onOutcome: (outcome: LinkOutcome) => void;
}

function canShare(link: string): boolean {
  return typeof navigator.share === "function" && (navigator.canShare?.({ url: link }) ?? true);
}

/** Un lien à envoyer, dans le pli : à copier, à partager, ou à scanner depuis un téléphone. */
export function LinkSlab({ link, texts, onOutcome }: LinkSlabProps) {
  const linkRef = useRef<HTMLParagraphElement>(null);
  // À la demande seulement : une photo de l'écran suffit alors pour avoir le lien.
  const [codeShown, setCodeShown] = useState(false);
  const codeId = useId();
  const hash = link.indexOf("#");
  return (
    <Slab variant="inset" className="px-4 pt-4 pb-4 sm:px-5 sm:pt-5 sm:pb-5">
      <div className="flex items-center justify-between gap-3 text-sm text-ink-muted">
        <p className="flex items-center gap-2">
          <Icon name="link" className="size-4 max-[24rem]:hidden" />
          {texts.label}
        </p>
        <Button
          variant="inverse-soft"
          size="sm"
          icon="qr-code"
          aria-expanded={codeShown}
          aria-controls={codeId}
          onClick={() => setCodeShown(!codeShown)}
          className="-my-1.5 -mr-1.5"
        >
          {texts.qr}
        </Button>
      </div>
      <p ref={linkRef} translate="no" className="mt-3.5 font-mono text-sm leading-[1.65] break-all select-all sm:text-[0.9375rem]">
        <span className="text-ink-muted">{link.slice(0, hash + 1)}</span>
        <span className="text-ink-foreground">{link.slice(hash + 1)}</span>
      </p>
      <div id={codeId}>
        <Collapse open={codeShown}>
          <div className="pt-4">
            <div className="grid place-items-center rounded-[0.875rem] bg-ink-foreground">
              <QrCode text={link} label={texts.qrLabel} className="w-full max-w-60 rounded-[inherit]" />
            </div>
            <p className="mt-2.5 text-sm text-ink-muted [text-wrap:pretty]">{texts.qrHint}</p>
          </div>
        </Collapse>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <CopyButton
          value={() => link}
          label={texts.copy}
          copiedLabel={texts.copied}
          copiedAnnouncement={texts.copiedAnnouncement}
          onCopied={() => onOutcome("done")}
          onRefused={() => {
            onOutcome("refused");
            selectText(linkRef.current);
          }}
          variant="inverse"
          className="grow max-sm:px-3"
        />
        {canShare(link) ? (
          <Button
            variant="inverse-soft"
            size="lg"
            icon="share"
            className="grow max-sm:px-3"
            onClick={() => {
              navigator.share({ url: link }).then(
                () => onOutcome("done"),
                // Partage abandonné : rien à dire.
                () => undefined,
              );
            }}
          >
            {texts.share}
          </Button>
        ) : null}
      </div>
    </Slab>
  );
}
