import type { FileHeader } from "../../../../crypto";
import { CipherText } from "../../../design-system/CipherText";
import { splitFileName } from "../../../design-system/file-name";
import { Icon } from "../../../design-system/Icon";
import { Noise } from "../../../design-system/Noise";
import { useFormat, useMessages } from "../../../i18n/context";
import { openMessages } from "../messages";

/**
 * Le fichier reçu. Son nom et sa taille sont chiffrés comme le reste : ils
 * apparaissent dès que le premier morceau est déchiffré. Tant qu'ils restent
 * chiffrés, le bruit ne s'agite que si un téléchargement est en cours.
 * L'extension reste toujours visible, même quand le nom est trop long.
 */
export function FilePanel({ header, ready, busy }: { header: FileHeader | null; ready: boolean; busy: boolean }) {
  const [base, extension] = header === null ? ["", ""] : splitFileName(header.name);
  const t = useMessages(openMessages).file;
  const format = useFormat();
  return (
    <div className="flex items-center gap-4 p-5 sm:p-7">
      <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-ink-raised text-ink-foreground shadow-[inset_0_0_0_1px_var(--ink-border)]">
        <Icon name={ready ? "check" : "file"} />
      </span>
      <div className="min-w-0 flex-1">
        {header === null ? (
          <>
            <Noise length={18} activity={busy ? "busy" : "calm"} className="h-6 overflow-hidden text-[0.9375rem] leading-6 text-ink-muted" />
            <p className="text-sm text-ink-muted">{t.encrypted}</p>
          </>
        ) : (
          <>
            <p className="flex min-w-0 font-medium text-ink-foreground">
              <span className="truncate">
                <CipherText text={base} mode="decipher" className="whitespace-pre" />
              </span>
              {extension === "" ? null : (
                <span className="shrink-0">
                  <CipherText text={extension} mode="decipher" className="whitespace-pre" />
                </span>
              )}
            </p>
            <p className="text-sm text-ink-muted tabular-nums">{format.size(header.size)}</p>
          </>
        )}
      </div>
    </div>
  );
}
