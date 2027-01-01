/** L'environnement d'un programme, tel que Node le donne. */
export type Environment = Readonly<Record<string, string | undefined>>;

/** Rend celui des deux textes que lit la personne qui lance le service : comme les scripts du dépôt, en français si son système l'est, en anglais sinon. */
export function speaker(env: Environment): (fr: string, en: string) => string {
  const french = /^fr(?:[_.-]|$)/i.test(env["LC_ALL"] || env["LC_MESSAGES"] || env["LANG"] || "");
  return (fr, en) => (french ? fr : en);
}

/** Dans la langue de ce système-ci. */
export const say = speaker(process.env);
