import type { ReactNode } from "react";

/** La colonne d'un écran où l'on fait une seule chose : créer, ouvrir, suivre ou demander un secret, y répondre. */
export function Column({ children }: { children: ReactNode }) {
  return <div className="gutter mx-auto w-full max-w-[42rem] pt-8 pb-24 sm:pt-[clamp(1.5rem,9svh,5rem)]">{children}</div>;
}
