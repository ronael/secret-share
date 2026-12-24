import type { ReactNode } from "react";
import { type PageName, projectConfig } from "../../../../project/config/index";
import { IN_PLACE, NEW_TAB } from "../../../core/links";
import { ButtonLink } from "../../../design-system/Button";
import { Heading } from "../../../design-system/Heading";
import { TEXT_LINK } from "../../../design-system/text-link";
import { useLocale, useMessages } from "../../../i18n/context";
import { guidesMessages } from "../messages";

/** Sur grand écran, le titre d'une partie est à gauche, son texte à droite. */
const TITLE_AND_TEXT = "grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,40rem)]";

/** Une page à lire : une question, sa réponse tout de suite, ses parties, et un seul bouton, vers l'accueil. */
export function Guide({ title, answer, intro, children }: { title: string; answer?: string; intro: string; children: ReactNode }) {
  const locale = useLocale();
  const { create } = useMessages(guidesMessages);
  return (
    <article className="gutter mx-auto w-full max-w-[76rem] pt-8 pb-24 sm:pt-[clamp(1.5rem,9svh,5rem)]">
      <Heading lead={title} soft={answer} className="max-w-[54rem]" />
      <p className="mt-6 max-w-[42rem] text-lead text-muted-foreground sm:mt-8">{intro}</p>
      {children}
      {projectConfig.creation === "public" ? (
        <p className={`${TITLE_AND_TEXT} mt-14`}>
          <ButtonLink href={projectConfig.pages.home[locale].path} {...IN_PLACE} size="lg" iconEnd="arrow-right" className="justify-self-start lg:col-start-2">
            {create}
          </ButtonLink>
        </p>
      ) : null}
    </article>
  );
}

export function GuideSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${TITLE_AND_TEXT} mt-16 lg:mt-20`}>
      <h2 id={id} className="text-card-title text-foreground">
        {title}
      </h2>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 text-muted-foreground">{children}</div>
    </section>
  );
}

/** Des cas qui se valent, un par ligne. */
export function Cases({ children }: { children: readonly ReactNode[] }) {
  return (
    <ul className="divide-y divide-border">
      {children.map((item, index) => (
        // L'ordre des phrases ne change jamais : leur place est une clé stable.
        <li key={index} className="py-4 first:pt-0 last:pb-0">
          {item}
        </li>
      ))}
    </ul>
  );
}

/** Ce qui se fait dans cet ordre. */
export function Steps({ children }: { children: readonly ReactNode[] }) {
  return (
    <ol className="grid list-decimal gap-4 pl-5">
      {children.map((item, index) => (
        // L'ordre des étapes ne change jamais : leur place est une clé stable.
        <li key={index} className="pl-2">
          {item}
        </li>
      ))}
    </ol>
  );
}

/** Une page d'un autre site, citée dans une phrase ou dans le tableau. */
export function Source({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} {...NEW_TAB} className={TEXT_LINK}>
      {label}
    </a>
  );
}

/** Une autre page d'ici, citée dans une phrase. */
export function PageLink({ name, label }: { name: PageName; label: string }) {
  const locale = useLocale();
  return (
    <a href={projectConfig.pages[name][locale].path} {...IN_PLACE} className={TEXT_LINK}>
      {label}
    </a>
  );
}
