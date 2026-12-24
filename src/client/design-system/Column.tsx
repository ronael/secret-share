import type { ReactNode } from "react";

/**
 * La colonne d'un écran où l'on fait une seule chose : créer, ouvrir, suivre ou demander un secret, y répondre.
 * Son titre peut la dépasser de quelques lettres : il garde ses deux lignes, et l'écran ne saute pas d'une étape à l'autre.
 */
export function Column({ children }: { children: ReactNode }) {
  return <div className="gutter mx-auto w-full max-w-[42rem] pt-8 pb-24 sm:pt-[clamp(1.5rem,9svh,5rem)] md:[&_h1]:-mr-16 lg:[&_h1]:-mr-24">{children}</div>;
}
