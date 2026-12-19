import { projectConfig } from "../../../../project/config/index";
import { Mark } from "../../../design-system/Mark";

const LINK = "rounded-sm transition-colors duration-150 hover:text-foreground";

/** `onCreate` : la création est sur cette page ; le lien y ramène au lieu d'ouvrir /new. */
export function Footer({ onCreate }: { onCreate?: () => void }) {
  const { sourceUrl, creation, paths, name, contact } = projectConfig;
  return (
    <footer className="mx-auto w-full max-w-[76rem] px-5 sm:px-8">
      <div className="flex flex-col gap-6 border-t border-border py-10 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2.5">
          <Mark className="size-5" />
          {name.display} · logiciel libre, licence MIT
        </p>
        <nav aria-label="Liens du site" className="flex flex-wrap gap-x-6 gap-y-2">
          {sourceUrl === null ? null : (
            <>
              <a href={sourceUrl} rel="noopener noreferrer" className={LINK}>
                Code source
              </a>
              <a href={`${sourceUrl}/security/policy`} rel="noopener noreferrer" className={LINK}>
                Signaler une faille
              </a>
            </>
          )}
          {contact.abuse === null ? null : (
            <a href={`mailto:${contact.abuse}`} className={LINK}>
              Signaler un lien abusif
            </a>
          )}
          {onCreate === undefined ? (
            <a href={paths.create} className={LINK}>
              {creation === "private" ? "Créer un secret (accès réservé)" : "Créer un secret"}
            </a>
          ) : (
            <button type="button" onClick={onCreate} className={LINK}>
              Créer un secret
            </button>
          )}
        </nav>
      </div>
    </footer>
  );
}
