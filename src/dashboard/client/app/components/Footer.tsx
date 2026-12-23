import { AnimatePresence, m } from "motion/react";
import { projectConfig } from "../../../../project/config/index";
import { NEW_TAB } from "../../../../client/core/links";
import { cn } from "../../../../client/design-system/cn";
import { ENTER, EXIT } from "../../../../client/design-system/motion";
import { Notice } from "../../../../client/design-system/Notice";
import { problemMessages } from "../../core/problem-messages";
import type { EntranceState } from "../../features/entrance/store";
import { useMessages } from "../../i18n/context";
import { appMessages } from "../messages";

const LINK = "transition-colors duration-150 hover:text-foreground";

/** Les adresses qu'on cherche depuis un tableau de bord. */
const PLACES = {
  site: `https://${projectConfig.domain}${projectConfig.paths.open}`,
  cloudflare: "https://dash.cloudflare.com/?to=/:account/workers-and-pages",
} as const;

export interface FooterProps {
  /** La session ouverte, et de quoi la fermer ; null devant la porte. */
  readonly session: { readonly leaving: boolean; readonly problem: EntranceState["problem"]; readonly onLeave: () => void } | null;
}

export function Footer({ session }: FooterProps) {
  const { links } = useMessages(appMessages);
  const explain = useMessages(problemMessages);
  const problem = session?.problem ?? null;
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
        <AnimatePresence initial={false}>
          {session === null ? null : (
            <m.button
              key="sortir"
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: ENTER }}
              exit={{ opacity: 0, transition: EXIT }}
              onClick={session.onLeave}
              aria-disabled={session.leaving || undefined}
              className={cn(LINK, "sm:ml-auto")}
            >
              {links.signOut}
            </m.button>
          )}
        </AnimatePresence>
      </nav>
      <Notice message={problem === null || typeof problem === "string" ? null : explain(problem)} className="pt-4 sm:justify-end" />
    </footer>
  );
}
