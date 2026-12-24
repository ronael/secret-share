// Les scripts répondent dans la langue du système : en français si LC_ALL,
// LC_MESSAGES ou LANG commence par « fr », en anglais sinon (la CI comprise).
const systemLanguage = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || "";

export const french = /^fr(?:[_.-]|$)/i.test(systemLanguage);

/** Le message dans la langue du système. */
export function say(fr, en) {
  return french ? fr : en;
}

// Un script sait qu'on le lance par `import.meta.main`, que Node ne connaît que depuis 22.18 et 24.2. Avec un autre, il
// finirait sans rien faire ni le dire, et un hook git croirait avoir tout relu. Tous les scripts passent par ici. Le
// wrangler du projet, lui, demande 22.19 : autant ne donner qu'un nombre.
const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
if (major < 22 || major === 23 || (major === 22 && minor < 19) || (major === 24 && minor < 2)) {
  console.error(say(`Node ${process.versions.node} ne convient pas : il faut la version 22.19, 24.2 ou une plus récente.`, `Node ${process.versions.node} will not do: version 22.19, 24.2 or a later one is needed.`));
  process.exit(1);
}

/** Un texte venu d'ailleurs, sans ses caractères invisibles, qui effaceraient ou retourneraient des lignes à l'écran. */
export function printable(text) {
  return text.replace(/[^\P{C}\n]/gu, "\ufffd");
}
