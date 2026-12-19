// Les scripts répondent dans la langue du système : en français si LC_ALL,
// LC_MESSAGES ou LANG commence par « fr », en anglais sinon (la CI comprise).
const systemLanguage = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || "";

export const french = /^fr(?:[_.-]|$)/i.test(systemLanguage);

/** Le message dans la langue du système. */
export function say(fr, en) {
  return french ? fr : en;
}
