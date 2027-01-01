import { type PageName, projectConfig } from "../../project/config/index";
import { cn } from "../design-system/cn";
import { PlainRequest } from "../features/ask/components/PlainRequest";
import { Footer } from "../features/landing/components/Footer";
import { PlainHome } from "../features/landing/components/PlainHome";
import { useLocale } from "../i18n/context";
import type { Locale } from "../i18n/locale";
import { plainMessages } from "./plain-messages";
import { Shell } from "./Shell";
import { isTextPage, TEXT_PAGES } from "./text-pages";

/**
 * Une page publique telle que la construction l'écrit (src/client/plain.tsx). Une page de texte n'a
 * pas de script : la voici entière. L'accueil et la demande en ont un, qui efface ce contenu en
 * démarrant : il sert à un robot, à un navigateur texte, ou à qui a coupé JavaScript. D'ici là,
 * app.css le cache : un lien de secret ouvre l'adresse de l'accueil, et l'accueil ne doit pas passer
 * sous les yeux de qui attend son secret.
 */
export function PlainPage({ page }: { page: PageName }) {
  const readers = useReaders();
  if (isTextPage(page)) {
    const TextPage = TEXT_PAGES[page];
    return (
      <Shell page={page} footer={<Footer support />}>
        <TextPage />
      </Shell>
    );
  }
  const notice = <NeedsScript readers={readers} />;
  return (
    <div className="before-script">
      {/* app.css cherche cet élément pour savoir que JavaScript manque : il n'existe que dans ce cas. */}
      <noscript>
        <span className="no-script" />
      </noscript>
      <div className="plain">
        <Shell page={page} footer={<Footer support={page === "home"} />}>
          {page === "home" ? <PlainHome notice={notice} /> : <PlainRequest notice={notice} />}
        </Shell>
      </div>
      <Late readers={readers} />
    </div>
  );
}

/** Les langues de qui peut lire la page : la sienne, puis les autres si l'adresse s'ouvre dans celle du navigateur. */
function useReaders(): readonly Locale[] {
  const { locales, fallbackLocale } = projectConfig;
  const locale = useLocale();
  return locale === fallbackLocale ? [locale, ...locales.filter((other) => other !== locale)] : [locale];
}

/** À la place du formulaire : pourquoi il manque. Dans <noscript>, ce n'est pas un texte de la page pour un robot. */
function NeedsScript({ readers }: { readers: readonly Locale[] }) {
  return (
    <noscript>
      <div className="rounded-card bg-card p-6 shadow-card sm:p-8">
        {readers.map((reader, index) => {
          const { title, body, link } = plainMessages[reader].needed;
          return (
            <div key={reader} lang={reader} className={cn(index > 0 && "mt-7 border-t border-border pt-7")}>
              <h2 className="text-card-title">{title}</h2>
              <p className="mt-3 text-muted-foreground">{body}</p>
              <p className="mt-3 text-muted-foreground">{link}</p>
            </div>
          );
        })}
      </div>
    </noscript>
  );
}

/**
 * Le script tarde (réseau très lent, navigateur trop ancien) : app.css ne montre ceci qu'au bout de
 * quelques secondes, et l'écrit d'après des attributs. Dans le texte de la page, un robot ou un
 * navigateur texte, qui vient de la lire en entier, y verrait une panne.
 */
function Late({ readers }: { readers: readonly Locale[] }) {
  return (
    <div className="late">
      <p className="fallback-brand">
        {/* « lazy » : sinon React demande en tête de page une image qui ne servira presque jamais. */}
        <img src="/favicon.svg" alt="" width="28" height="28" loading="lazy" />
        <span data-text={projectConfig.name.display} />
      </p>
      <div className="fallback">
        {readers.map((reader) => {
          const { title, body } = plainMessages[reader].late;
          return (
            <p key={reader} lang={reader}>
              <strong data-text={title} />
              <span data-text={body} />
            </p>
          );
        })}
      </div>
    </div>
  );
}
