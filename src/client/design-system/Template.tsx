import { Fragment, type ReactNode } from "react";

/**
 * Un texte traduit où « {nom} » marque la place d'un élément : un lien, une adresse.
 * Chaque langue garde ainsi son ordre des mots ; un nom sans élément reste écrit tel quel.
 */
export function Template({ text, slots }: { text: string; slots: Record<string, ReactNode> }) {
  return text.split(/(\{\w+\})/).map((part, index) => {
    const slot = /^\{(\w+)\}$/.exec(part)?.[1];
    // L'ordre des morceaux ne change jamais : leur place est une clé stable.
    return <Fragment key={index}>{slot === undefined || !(slot in slots) ? part : slots[slot]}</Fragment>;
  });
}
