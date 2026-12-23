import { projectConfig } from "../../../../project/config/index";
import { IN_PLACE, NEW_TAB } from "../../../../client/core/links";
import { useMessages } from "../../i18n/context";
import { appMessages } from "../messages";

const LINK = "transition-colors duration-150 hover:text-foreground";

/** Les adresses qu'on cherche depuis un tableau de bord. Celle de la déconnexion est tenue par Cloudflare Access. */
const PLACES = {
  site: `https://${projectConfig.domain}${projectConfig.paths.open}`,
  cloudflare: "https://dash.cloudflare.com/?to=/:account/workers-and-pages",
  signOut: "/cdn-cgi/access/logout",
} as const;

export function Footer() {
  const { links } = useMessages(appMessages);
  return (
    <footer className="gutter mx-auto w-full max-w-[76rem] pb-10">
      <nav aria-label={links.label} className="flex flex-wrap gap-x-6 gap-y-3 border-t border-border pt-6 text-sm text-muted-foreground">
        <a href={PLACES.site} {...NEW_TAB} className={LINK}>
          {links.site}
        </a>
        {projectConfig.sourceUrl === null ? null : (
          <a href={projectConfig.sourceUrl} {...NEW_TAB} className={LINK}>
            {links.code}
          </a>
        )}
        <a href={PLACES.cloudflare} {...NEW_TAB} className={LINK}>
          {links.cloudflare}
        </a>
        <a href={PLACES.signOut} {...IN_PLACE} className={`${LINK} sm:ml-auto`}>
          {links.signOut}
        </a>
      </nav>
    </footer>
  );
}
