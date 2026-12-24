import { useState } from "react";
import { NEW_TAB } from "../../../core/links";
import { ActionBar, BAR_ACTION } from "../../../design-system/ActionBar";
import { Button } from "../../../design-system/Button";
import { Detail } from "../../../design-system/Detail";
import { splitFileName } from "../../../design-system/file-name";
import { Heading } from "../../../design-system/Heading";
import { type LinkOutcome, LinkSlab } from "../../../design-system/LinkSlab";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useFormat, useMessages } from "../../../i18n/context";
import { createMessages } from "../messages";
import type { CreatedSecret } from "../usecases/create-secret";

/** Ce qui part avec le lien : le nom (extension toujours visible) et la taille. */
function SentFile({ file }: { file: { name: string; size: number } }) {
  const [base, extension] = splitFileName(file.name);
  const format = useFormat();
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span translate="no" className="flex min-w-0" title={file.name}>
        <span className="truncate">{base}</span>
        <span className="max-w-full shrink-0 truncate">{extension}</span>
      </span>
      <span className="shrink-0 text-sm font-normal text-muted-foreground tabular-nums">{format.size(file.size)}</span>
    </span>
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
  const [outcome, setOutcome] = useState<LinkOutcome | null>(null);

  return (
    <div>
      {titled ? <Heading level={2} size="card" lead={t.lead} soft={t.soft} focusOnMount className="px-4 pt-5 sm:px-5 sm:pt-6" /> : null}

      <div className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        <LinkSlab link={result.link} texts={t.link} onOutcome={setOutcome} />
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
          <a href={result.followLink} {...NEW_TAB} className={`${TEXT_LINK} touch-target relative inline-block rounded-sm`}>
            {t.followAction}
          </a>
        </Detail>
      </dl>

      <ActionBar
        note={outcome === "done" ? t.dontTry : t.shownOnce}
        spoken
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
