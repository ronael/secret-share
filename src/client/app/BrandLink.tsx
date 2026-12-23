import { type FocusEvent, useEffect, useState } from "react";
import { projectConfig } from "../../project/config/index";
import { IN_PLACE } from "../core/links";
import { Mark } from "../design-system/Mark";
import { useLocale } from "../i18n/context";

/** Le clin d'œil d'accueil attend que le haut de page soit posé. */
const GREETING_DELAY_MS = 1400;
/** Une seule fois par chargement de la page. */
let greeted = false;

/**
 * La marque et le nom, qui ramènent à l'accueil, dans la langue de la page. L'œil fait un clin d'œil
 * quand on le pointe, qu'on le touche ou qu'on l'atteint au clavier ; avec `greet`, il en fait un de
 * lui-même à l'arrivée.
 */
export function BrandLink({ greet }: { greet: boolean }) {
  const locale = useLocale();
  const [winks, setWinks] = useState(0);
  const wink = () => setWinks((count) => count + 1);
  const winkOnKeyboardFocus = (event: FocusEvent<HTMLAnchorElement>) => {
    if (event.currentTarget.matches(":focus-visible")) wink();
  };

  useEffect(() => {
    if (!greet || greeted) return;
    let timer: number | undefined;
    // Dans un onglet ouvert en arrière-plan, il attend qu'on le regarde.
    const start = () => {
      if (document.visibilityState !== "visible" || timer !== undefined) return;
      timer = window.setTimeout(() => {
        greeted = true;
        setWinks((count) => count + 1);
      }, GREETING_DELAY_MS);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      document.removeEventListener("visibilitychange", start);
      window.clearTimeout(timer);
    };
  }, [greet]);

  return (
    <a
      href={projectConfig.pages.home[locale].path}
      {...IN_PLACE}
      onPointerEnter={wink}
      onFocus={winkOnKeyboardFocus}
      className="-m-1.5 flex items-center gap-2.5 rounded-full p-1.5 pr-3 text-[0.9375rem] leading-tight font-semibold tracking-[-0.02em] transition-opacity duration-150 hover:opacity-80"
    >
      <Mark winks={winks} />
      {projectConfig.name.display}
    </a>
  );
}
