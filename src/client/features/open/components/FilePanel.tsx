import type { FileHeader } from "../../../../crypto";
import { formatSize } from "../../../core/format";
import { CipherText } from "../../../design-system/CipherText";
import { Icon } from "../../../design-system/Icon";
import { Noise } from "../../../design-system/Noise";

/**
 * Le fichier reçu. Son nom et sa taille sont chiffrés comme le reste : ils
 * apparaissent dès que le premier morceau est déchiffré. Tant qu'ils restent
 * chiffrés, le bruit ne s'agite que si un téléchargement est en cours.
 */
export function FilePanel({ header, ready, busy }: { header: FileHeader | null; ready: boolean; busy: boolean }) {
  return (
    <div className="flex items-center gap-4 p-5 sm:p-7">
      <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-ink-raised text-ink-foreground shadow-[inset_0_0_0_1px_var(--ink-border)]">
        <Icon name={ready ? "check" : "file"} />
      </span>
      <div className="min-w-0 flex-1">
        {header === null ? (
          <>
            <Noise length={18} activity={busy ? "busy" : "calm"} className="h-6 overflow-hidden text-[0.9375rem] leading-6 text-ink-muted" />
            <p className="text-sm text-ink-muted">Nom et taille chiffrés</p>
          </>
        ) : (
          <>
            <p className="truncate font-medium text-ink-foreground">
              <CipherText text={header.name} mode="decipher" className="whitespace-pre" />
            </p>
            <p className="text-sm text-ink-muted tabular-nums">{formatSize(header.size)}</p>
          </>
        )}
      </div>
    </div>
  );
}
