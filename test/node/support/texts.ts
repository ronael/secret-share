/** Les textes d'un dictionnaire, et ce qui cloche dans chacun. */
import { projectConfig } from "../../../src/project/config";

/** Chaque texte, avec son chemin. */
export type Texts = readonly (readonly [path: string, text: string])[];

/** Tous les textes d'une valeur. Une fonction n'en donne pas : à l'appelant de l'appeler. */
export function strings(value: unknown, path: string): Texts {
  if (typeof value === "string") return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((item, index) => strings(item, `${path}[${index}]`));
  if (value !== null && typeof value === "object") return Object.entries(value).flatMap(([key, item]) => strings(item, `${path}.${key}`));
  return [];
}

/** Ceux qui sont vides, ou qui portent une espace en trop. */
export function untidy(texts: Texts): Texts {
  return texts.filter(([, text]) => text.trim() === "" || text !== text.trim() || text.includes("  "));
}

/**
 * Ceux où une espace insécable suit un trait d'union soudé (U+2060) dans le même morceau
 * (« dites-le-lui : ») : le Safari d'iOS 26 y passe quand même à la ligne, qui commence alors par « : ».
 */
export function splitBySafari(texts: Texts): Texts {
  return texts.filter(([, text]) => text.split(" ").some((piece) => /\u2060.*[\u00a0\u202f]/.test(piece)));
}

/** Ceux où il reste du français. Le nom du service, lui, est le même dans toutes les langues. */
export function stillFrench(texts: Texts): Texts {
  return texts.filter(([, text]) => /[àâçéèêëîïôûùüÿœ«»\u202f]/i.test(text.replaceAll(projectConfig.name.display, "")));
}
