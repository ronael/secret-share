import type { ReactNode } from "react";
import { projectConfig } from "../../project/config/index";
import { ButtonLink } from "../design-system/Button";
import { Mark } from "../design-system/Mark";

/** Cadre commun : la marque en haut, le contenu, et rien qui distraie. */
export function Shell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="relative z-10 mx-auto flex w-full max-w-[76rem] items-center justify-between px-5 py-4 sm:px-8 sm:py-5">
        <a
          href={projectConfig.paths.open}
          className="-m-1.5 flex items-center gap-2.5 rounded-full p-1.5 pr-3 text-[0.9375rem] font-semibold tracking-[-0.02em] transition-opacity duration-150 hover:opacity-80"
        >
          <Mark />
          {projectConfig.name.display}
        </a>
        {projectConfig.sourceUrl === null ? null : (
          <ButtonLink href={projectConfig.sourceUrl} variant="ghost" size="sm" icon="github" rel="noopener noreferrer">
            Code source
          </ButtonLink>
        )}
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      {footer}
    </div>
  );
}
