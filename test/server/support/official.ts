/** Ce que disent les pages de tout site en ligne chez Cloudflare, l'original comme ses copies. */
export const HOSTED_WORDS = [
  "cloudflare",
  "101 townsend",
  "états-unis",
  "united states",
  "europ[eé]",
  "notre hébergeur",
  "our host",
  "gratuit",
  // « free software » se dit aussi d'un site installé, et "free" est un de ses réglages.
  String.raw`\bfree\b(?! software|":)`,
  "quels pays",
  "which countries",
];

/**
 * Ce qui n'est vrai que du site officiel : son nom, son hébergeur, son éditeur, ses promesses. Aucun de ces mots
 * ne paraît sur un site installé chez quelqu'un, l'adresse du code source mise à part. Les tests les cherchent
 * dans ses pages écrites d'avance, et scripts/e2e.mjs dans ce que montre son script.
 */
export const OFFICIAL_WORDS = [
  ...HOSTED_WORDS,
  "read ?once",
  "onetime secret",
  "contrôle automatique",
  "automatic check",
  "vérifiée chaque jour",
  "checked every day",
  "live-check",
  "particulier",
  "private individual",
  "rester anonyme",
  "stay anonymous",
  "cnil",
  "en français ou en anglais",
  "in french or english",
  "une personne lit",
  "a person reads",
  "mis à jour le",
  "updated",
  "offrir un café",
  "buy me a coffee",
  "buymeacoffee",
];

export const TRUE_OF_OFFICIAL = new RegExp(OFFICIAL_WORDS.join("|"), "i");
