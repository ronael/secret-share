import { type ReactNode, useId, useRef, useState } from "react";
import { NEW_TAB } from "../../../core/links";
import { selectText } from "../../../core/select-text";
import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { Button } from "../../../design-system/Button";
import { Collapse } from "../../../design-system/Collapse";
import { CopyButton } from "../../../design-system/CopyButton";
import { splitFileName } from "../../../design-system/file-name";
import { Heading } from "../../../design-system/Heading";
import { Icon, type IconName } from "../../../design-system/Icon";
import { QrCode } from "../../../design-system/QrCode";
import { Slab } from "../../../design-system/Slab";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useFormat, useMessages } from "../../../i18n/context";
import { createMessages } from "../messages";
import type { CreatedSecret } from "../usecases/create-secret";

/** Une ligne de rappel, comme celles des réglages : ce que c'est à gauche, la valeur à droite. */
function Detail({ icon, term, children }: { icon: IconName; term: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-6 py-2 text-[0.9375rem]">
      <dt className="flex shrink-0 items-center gap-2 text-muted-foreground">
        <Icon name={icon} className="size-[1.125rem]" />
        {term}
      </dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  );
}

/** Ce qui part avec le lien : le nom (extension toujours visible) et la taille. */
function SentFile({ file }: { file: { name: string; size: number } }) {
  const [base, extension] = splitFileName(file.name);
  const format = useFormat();
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span translate="no" className="flex min-w-0" title={file.name}>
        <span className="truncate">{base}</span>
        <span className="shrink-0">{extension}</span>
      </span>
      <span className="shrink-0 text-sm font-normal text-muted-foreground tabular-nums">{format.size(file.size)}</span>
    </span>
  );
}

function canShare(link: string): boolean {
  return typeof navigator.share === "function" && (navigator.canShare?.({ url: link }) ?? true);
}

/** Ce qu'est devenu le lien : copié ou partagé, ou la copie a été refusée. */
type Outcome = "done" | "refused";

/** Le lien, dans le pli : à copier, à partager, ou à scanner depuis un téléphone. */
function LinkSlab({ link, onOutcome }: { link: string; onOutcome: (outcome: Outcome) => void }) {
  const t = useMessages(createMessages).result;
  const linkRef = useRef<HTMLParagraphElement>(null);
  // À la demande seulement : une photo de l'écran suffit alors pour ouvrir le secret.
  const [codeShown, setCodeShown] = useState(false);
  const codeId = useId();
  const hash = link.indexOf("#");
  return (
    <Slab variant="inset" className="px-4 pt-4 pb-4 sm:px-5 sm:pt-5 sm:pb-5">
      <div className="flex items-center justify-between gap-3 text-sm text-ink-muted">
        <p className="flex items-center gap-2">
          <Icon name="link" className="size-4 max-[24rem]:hidden" />
          {t.oneTime}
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
          {t.qr}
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
              <QrCode text={link} label={t.qrLabel} className="w-full max-w-60 rounded-[inherit]" />
            </div>
            <p className="mt-2.5 text-sm text-ink-muted [text-wrap:pretty]">{t.qrHint}</p>
          </div>
        </Collapse>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <CopyButton
          value={() => link}
          label={t.copy}
          copiedLabel={t.copied}
          copiedAnnouncement={t.copiedAnnouncement}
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
            {t.share}
          </Button>
        ) : null}
      </div>
    </Slab>
  );
}

export interface ResultViewProps {
  result: CreatedSecret;
  onStartOver: () => void;
  /** Le titre est dans la carte, ou déjà au-dessus d'elle. */
  titled: boolean;
}

/** Le lien créé, dans la carte où l'on a écrit le secret : à copier ou à partager tout de suite, il n'est affiché qu'ici. */
export function ResultView({ result, onStartOver, titled }: ResultViewProps) {
  const t = useMessages(createMessages).result;
  const format = useFormat();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  return (
    <div>
      {titled ? <Heading level={2} size="card" lead={t.lead} soft={t.soft} focusOnMount className="px-4 pt-5 sm:px-5 sm:pt-6" /> : null}

      <div className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        <LinkSlab link={result.link} onOutcome={setOutcome} />
      </div>

      <dl className="divide-y divide-border px-4 pb-2 sm:px-5">
        {result.file === null ? null : (
          <Detail icon="file" term={t.file}>
            <SentFile file={result.file} />
          </Detail>
        )}
        <Detail icon="clock" term={t.expires}>
          {format.deadline(result.expiresAt)}
        </Detail>
        {result.hasPassphrase ? (
          <Detail icon="key" term={t.passphrase}>
            {t.passphraseApart}
          </Detail>
        ) : null}
        {/* Un lien à ouvrir, pas un bouton « Copier » : le lien de suivi, copié par erreur, partirait à la place du secret. */}
        <Detail icon="eye" term={t.follow}>
          <a href={result.followLink} {...NEW_TAB} className={`${TEXT_LINK} touch-target relative rounded-sm`}>
            {t.followAction}
          </a>
        </Detail>
      </dl>

      <ActionBar
        note={outcome === "done" ? t.dontTry : t.shownOnce}
        error={outcome === "refused" ? t.copyRefused : null}
        className="border-t border-border p-4 sm:px-5"
      >
        <Button variant="secondary" size="lg" icon="back" onClick={onStartOver} className={BAR_ACTION}>
          {t.again}
        </Button>
      </ActionBar>
    </div>
  );
}
