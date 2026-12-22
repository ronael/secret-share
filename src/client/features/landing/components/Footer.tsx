import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE, NEW_TAB } from "../../../core/links";
import { Mark } from "../../../design-system/Mark";
import { useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";

const LINK = "touch-target relative rounded-sm transition-colors duration-150 hover:text-foreground";

/** `onCreate` : la création est sur cette page ; le lien y ramène au lieu d'ouvrir /new. */
export function Footer({ onCreate }: { onCreate?: () => void }) {
  const { sourceUrl, creation, paths, name, contact } = projectConfig;
  const t = useMessages(landingMessages).footer;
  return (
    <footer className="gutter mx-auto w-full max-w-[76rem]">
      {/* Côte à côte seulement quand les cinq liens tiennent sur une ligne à côté de la marque. */}
      <div className="flex flex-col gap-6 border-t border-border py-10 text-sm text-muted-foreground xl:flex-row xl:items-center xl:justify-between">
        <p className="flex items-center gap-2.5">
          <Mark className="size-5" />
          {name.display} · {t.license}
        </p>
        <nav aria-label={t.nav} className="flex flex-wrap gap-x-6 gap-y-2 pointer-coarse:gap-y-6">
          {sourceUrl === null ? null : (
            <>
              <a href={sourceUrl} {...NEW_TAB} className={LINK}>
                {t.source}
              </a>
              <a href={`${sourceUrl}/security/policy`} {...NEW_TAB} className={LINK}>
                {t.security}
              </a>
            </>
          )}
          {contact.abuse === null ? null : (
            <a href={`mailto:${contact.abuse}`} className={LINK}>
              {t.abuse}
            </a>
          )}
          <a href={paths.legal} {...IN_PLACE} className={LINK}>
            {t.legal}
          </a>
          {onCreate === undefined ? (
            <a href={paths.create} {...IN_PLACE} className={LINK}>
              {creation === "private" ? t.createPrivate : t.create}
            </a>
          ) : (
            <button type="button" onClick={onCreate} className={LINK}>
              {t.create}
            </button>
          )}
        </nav>
      </div>
    </footer>
  );
}
