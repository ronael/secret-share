import { Children, type ReactNode, useId } from "react";
import { isPublished, projectConfig } from "../../../../project/config/index";
import { COMMIT } from "../../../core/commit";
import { IN_PLACE, NEW_TAB } from "../../../core/links";
import { buttonClass } from "../../../design-system/Button";
import { cn } from "../../../design-system/cn";
import { Cup } from "../../../design-system/Cup";
import { Mark } from "../../../design-system/Mark";
import { Template } from "../../../design-system/Template";
import { useLocale, useMessages } from "../../../i18n/context";
import { landingMessages } from "../messages";

const LINK = "touch-target relative rounded-sm transition-colors duration-150 hover:text-foreground";
/** Sur un téléphone, un nom passe sur deux lignes : il reste d'un seul bloc, qui répond partout. */
const LIST_LINK = `${LINK} inline-block text-left`;
/** Un lien pris dans une phrase : souligné, sinon rien ne le distingue des mots voisins. */
const LINK_IN_TEXT = `${LINK} underline decoration-border-strong underline-offset-[0.2em]`;

/**
 * `onCreate` : la création est sur cette page ; le lien y ramène au lieu d'en ouvrir une autre. `light` : le
 * voyant du service, que les pages sans script n'ont pas. `support` : proposer d'offrir un café. L'écran d'un
 * lien ne le fait jamais : la personne croirait devoir payer pour lire, ou pour répondre.
 */
export function Footer({ onCreate, light, support = false }: { onCreate?: () => void; light?: ReactNode; support?: boolean }) {
  const { sourceUrl, supportUrl, evidence, creation, paths, pages, name, contact } = projectConfig;
  const reading = (["compare", "sentPassword", "trust"] as const).filter(isPublished);
  const locale = useLocale();
  const t = useMessages(landingMessages).footer;
  return (
    <footer className="gutter mx-auto w-full max-w-[76rem]">
      <div className="flex flex-col gap-10 border-t border-border py-12 text-sm text-muted-foreground lg:flex-row lg:justify-between lg:gap-12">
        <div>
          <p className="flex items-center gap-2.5">
            <Mark className="size-5" />
            {name.display} · {t.license}
          </p>
          {light === undefined ? null : <div className="mt-2">{light}</div>}
          <Version />
          {support && supportUrl !== null ? (
            <a href={supportUrl} {...NEW_TAB} className={buttonClass("secondary", "md", "group mt-6")}>
              <Cup className="size-6 transition-transform duration-150 ease-out motion-safe:group-hover:-rotate-6" />
              {t.support}
            </a>
          ) : null}
        </div>
        {/* Deux colonnes sur un téléphone : les pages à lire, aux titres plus longs, passent dessous. */}
        <nav aria-label={t.nav} className={cn("grid grid-cols-2 gap-x-8 gap-y-10", reading.length > 0 && "sm:grid-cols-[auto_auto_auto] sm:justify-between", "lg:gap-x-16")}>
          <Group title={t.groups.service}>
            {onCreate === undefined ? (
              <a href={creation === "private" ? paths.create : pages.home[locale].path} {...IN_PLACE} className={LIST_LINK}>
                {creation === "private" ? t.createPrivate : t.create}
              </a>
            ) : (
              <button type="button" onClick={onCreate} className={LIST_LINK}>
                {t.create}
              </button>
            )}
            {isPublished("request") ? (
              <a href={pages.request[locale].path} {...IN_PLACE} className={LIST_LINK}>
                {t.request}
              </a>
            ) : null}
          </Group>
          <Group title={t.groups.project}>
            {sourceUrl === null ? null : (
              <a href={sourceUrl} {...NEW_TAB} className={LIST_LINK}>
                {t.source}
              </a>
            )}
            {evidence.repository === null ? null : (
              <a href={`${evidence.repository}/security/policy`} {...NEW_TAB} className={LIST_LINK}>
                {t.security}
              </a>
            )}
            {contact.abuse === null ? null : (
              <a href={`mailto:${contact.abuse}`} className={LIST_LINK}>
                {t.abuse}
              </a>
            )}
            <a href={pages.legal[locale].path} {...IN_PLACE} className={LIST_LINK}>
              {t.legal}
            </a>
          </Group>
          {reading.length === 0 ? null : (
            <Group title={t.groups.reading} className="col-span-2 sm:col-span-1">
              {reading.map((page) => (
                <a key={page} href={pages[page][locale].path} {...IN_PLACE} className={LIST_LINK}>
                  {t[page]}
                </a>
              ))}
            </Group>
          )}
        </nav>
      </div>
    </footer>
  );
}

/** Des liens de même sorte, sous leur titre. Un lien absent de cette instance ne laisse pas de ligne vide. */
function Group({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <p id={id} className="font-medium text-foreground">
        {title}
      </p>
      <ul aria-labelledby={id} className="mt-4 grid gap-3 pointer-coarse:gap-6">
        {Children.map(children, (link) => (link === null ? null : <li>{link}</li>))}
      </ul>
    </div>
  );
}

/** Quel code est en ligne, et où voir qu'il est bien celui-là. Une page piégée peut mentir ici : les contrôles, eux, sont chez GitHub. */
function Version() {
  const { sourceUrl, evidence } = projectConfig;
  const t = useMessages(landingMessages).footer;
  if (sourceUrl === null || COMMIT === null) return null;
  return (
    <p className="mt-2 pl-[1.875rem]">
      <Template
        text={t.version}
        slots={{
          commit: (
            <a href={`${sourceUrl}/commit/${COMMIT}`} {...NEW_TAB} className={`${LINK_IN_TEXT} font-mono text-[0.8125rem]`}>
              {COMMIT.slice(0, 7)}
            </a>
          ),
          checked: (
            <a href={`${sourceUrl}/actions/workflows/${evidence.dailyCheck}`} {...NEW_TAB} className={LINK_IN_TEXT}>
              {t.checked}
            </a>
          ),
        }}
      />
    </p>
  );
}
