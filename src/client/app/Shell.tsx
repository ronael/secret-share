import type { ReactNode } from "react";
import { projectConfig } from "../../project/config/index";
import { IN_PLACE, NEW_TAB } from "../core/links";
import { ButtonLink } from "../design-system/Button";
import { Mark } from "../design-system/Mark";
import { useMessages } from "../i18n/context";
import { LanguageSwitch } from "./LanguageSwitch";
import { appMessages } from "./messages";

/** Cadre commun : la marque en haut, le contenu, et rien qui distraie. */
export function Shell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const t = useMessages(appMessages);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="relative z-10 mx-auto flex w-full max-w-[76rem] items-center justify-between px-5 py-4 sm:px-8 sm:py-5">
        <a
          href={projectConfig.paths.open}
          {...IN_PLACE}
          className="-m-1.5 flex items-center gap-2.5 rounded-full p-1.5 pr-3 text-[0.9375rem] leading-tight font-semibold tracking-[-0.02em] transition-opacity duration-150 hover:opacity-80"
        >
          <Mark />
          {projectConfig.name.display}
        </a>
        <div className="-mr-1.5 flex items-center gap-1">
          <LanguageSwitch />
          {projectConfig.sourceUrl === null ? null : (
            <ButtonLink href={projectConfig.sourceUrl} {...NEW_TAB} variant="ghost" size="sm" icon="github" aria-label={t.source} className="max-sm:gap-0 max-sm:px-2">
              {/* Sur un téléphone, l'icône seule : la marque et la langue gardent leur place. */}
              <span className="max-sm:hidden">{t.source}</span>
            </ButtonLink>
          )}
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      {footer}
    </div>
  );
}
