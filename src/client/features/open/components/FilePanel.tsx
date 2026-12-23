import { CipherText } from "../../../design-system/CipherText";
import { splitFileName } from "../../../design-system/file-name";
import { Icon } from "../../../design-system/Icon";
import { Noise } from "../../../design-system/Noise";
import { Panel, PanelBody, PanelHeader } from "../../../design-system/Panel";
import { Swap } from "../../../design-system/Swap";
import { useFormat, useMessages } from "../../../i18n/context";
import { type OpenMessages, openMessages } from "../messages";
import { isRiskyFile } from "../risky-file";
import type { OpenPhase, OpenState } from "../store";

export type FilePhase = Extract<OpenPhase, { name: "file-downloading" | "file-failed" | "file-ready" }>;

/** De 0 à 1. */
export function downloaded(phase: FilePhase): number {
  if (phase.name === "file-ready") return 1;
  if (phase.name === "file-failed") return 0;
  return phase.size === 0 ? 1 : phase.received / phase.size;
}

/** De quoi se méfier : du fichier lui-même, dès que son nom est connu, ou de ce que contient une archive, une fois reçue. */
function warningFor(phase: FilePhase, t: OpenMessages["file"]): string | null {
  const header = phase.name === "file-ready" ? phase.file.header : phase.header;
  if (header !== null && isRiskyFile(header.name)) return t.risky;
  return phase.name === "file-ready" && phase.file.riskyInside !== null ? t.riskyInside(phase.file.riskyInside) : null;
}

/**
 * Le fichier reçu, au centre du pli ; le bruit se dissipe de gauche à droite à mesure
 * qu'il se déchiffre. Son nom et sa taille sont chiffrés comme le reste : ils apparaissent
 * avec le premier morceau. L'extension reste visible, même quand le nom est trop long.
 */
export function FilePanel({ phase, info }: { phase: FilePhase; info: OpenState["info"] }) {
  const t = useMessages(openMessages);
  const format = useFormat();
  const ready = phase.name === "file-ready";
  const header = phase.name === "file-ready" ? phase.file.header : phase.header;
  const [base, extension] = header === null ? ["", ""] : splitFileName(header.name);
  const warning = warningFor(phase, t.file);
  return (
    <Panel>
      <PanelHeader
        icon={ready ? "unlock" : "lock"}
        label={ready ? t.decrypted : info === null ? t.sealed.content : t.sealed.label(info)}
      />
      <PanelBody noise={ready ? null : phase.name === "file-downloading" ? "busy" : "calm"} hole="wide" cleared={downloaded(phase)}>
        <div className="relative grid min-w-0 grid-cols-[minmax(0,1fr)] content-center justify-items-center px-5 pt-3 pb-6 text-center sm:px-7 sm:pb-8">
          <span className="mb-4 grid size-14 place-items-center rounded-[16px] bg-ink-raised text-ink-foreground shadow-[inset_0_0_0_1px_var(--ink-border)]">
            <Swap showAlt={ready} main={<Icon name="file" className="size-6" />} alt={<Icon name="check" className="size-6" />} />
          </span>
          {header === null ? (
            <>
              <Noise
                length={18}
                activity={phase.name === "file-downloading" ? "busy" : "calm"}
                className="h-7 w-[18ch] overflow-hidden text-[1.0625rem] leading-7 text-ink-muted"
              />
              <p className="text-sm text-ink-muted">{t.file.encrypted}</p>
            </>
          ) : (
            <>
              <p className="flex max-w-full min-w-0 text-[1.0625rem] leading-7 font-medium text-ink-foreground" title={header.name}>
                <span className="truncate">
                  <CipherText text={base} mode="decipher" oneLine />
                </span>
                {extension === "" ? null : (
                  <span className="shrink-0">
                    <CipherText text={extension} mode="decipher" oneLine />
                  </span>
                )}
              </p>
              <p className="text-sm text-ink-muted tabular-nums">{format.size(header.size)}</p>
              {warning === null ? null : (
                <p role="alert" className="mt-3 flex max-w-[26rem] items-start gap-1.5 text-left text-sm text-ink-danger">
                  <Icon name="alert" className="mt-0.5 size-4" />
                  {warning}
                </p>
              )}
            </>
          )}
        </div>
      </PanelBody>
    </Panel>
  );
}
