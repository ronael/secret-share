import type { ReactNode } from "react";
import { projectConfig } from "../../project/config/index";
import { NEW_TAB } from "../core/links";
import { ButtonLink } from "../design-system/Button";
import { useMessages } from "../i18n/context";
import { BrandLink } from "./BrandLink";
import { LanguageSwitch } from "./LanguageSwitch";
import { appMessages } from "./messages";

/**
 * Cadre commun : la marque en haut, le contenu, et rien qui distraie.
 * Sur l'accueil (`greet`), la marque fait un clin d'œil à l'arrivée ; ailleurs, seulement quand on la pointe.
 */
export function Shell({ children, footer, greet = false }: { children: ReactNode; footer?: ReactNode; greet?: boolean }) {
  const t = useMessages(appMessages);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="gutter relative z-10 mx-auto flex w-full max-w-[76rem] items-center justify-between py-4 sm:py-5">
        <BrandLink greet={greet} />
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
