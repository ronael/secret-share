import type { ReactNode } from "react";
import { type PageName, projectConfig } from "../../project/config/index";
import { NEW_TAB } from "../core/links";
import { ButtonLink } from "../design-system/Button";
import { useMessages } from "../i18n/context";
import { BrandLink } from "./BrandLink";
import { LanguageSwitch } from "./LanguageSwitch";
import { appMessages } from "./messages";

/**
 * Cadre commun : la marque en haut, le contenu, et rien qui distraie.
 * `page` : la page publique affichée, s'il y en a une ; elle a une adresse par langue. Sur l'accueil,
 * la marque fait un clin d'œil à l'arrivée ; ailleurs, seulement quand on la pointe.
 */
export function Shell({ children, footer, page }: { children: ReactNode; footer?: ReactNode; page?: PageName | undefined }) {
  const { repository } = projectConfig.evidence;
  const t = useMessages(appMessages);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="gutter relative z-10 mx-auto flex w-full max-w-[76rem] items-center justify-between py-4 sm:py-5">
        <BrandLink greet={page === "home"} />
        <div className="-mr-1.5 flex items-center gap-1">
          <LanguageSwitch page={page} />
          {/* En tête de page, le code se lit comme une preuve : seulement celui du dépôt d'où part ce site. */}
          {repository === null ? null : (
            <ButtonLink href={repository} {...NEW_TAB} variant="ghost" size="sm" icon="github" aria-label={t.source} className="max-sm:gap-0 max-sm:px-2">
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
