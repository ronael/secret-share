import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { detectLocale } from "../../client/i18n/locale";
import { Board, type BoardStores } from "./app/Board";
import { LanguageProvider } from "./i18n/context";

/** Monte le tableau dans la page, dans la première langue du navigateur que parle le site. */
export function mountBoard(stores: BoardStores, options: { example?: boolean } = {}): void {
  const container = document.getElementById("app");
  if (container === null) throw new Error("Élément #app introuvable");
  const preferred = navigator.languages.length > 0 ? navigator.languages : [navigator.language];
  const locale = detectLocale(preferred);
  document.documentElement.lang = locale;
  createRoot(container).render(
    <StrictMode>
      <LanguageProvider locale={locale} preferred={preferred}>
        <LazyMotion features={domAnimation} strict>
          <MotionConfig reducedMotion="user">
            <Board stores={stores} {...options} />
          </MotionConfig>
        </LazyMotion>
      </LanguageProvider>
    </StrictMode>,
  );
}
