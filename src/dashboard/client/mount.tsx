import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { detectLocale } from "../../client/i18n/locale";
import { App, type AppProps } from "./app/App";
import { LanguageProvider } from "./i18n/context";

/** Monte l'application dans la page, dans la première langue du navigateur que parle le site. */
export function mountApp(props: AppProps): void {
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
            <App {...props} />
          </MotionConfig>
        </LazyMotion>
      </LanguageProvider>
    </StrictMode>,
  );
}
