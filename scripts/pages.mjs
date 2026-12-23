// Les pages publiques vues de la construction : leur fichier, et ce que leur <head> dit aux moteurs
// de recherche et aux aperçus de lien. Tout part de `projectConfig.pages`.
import { pageTitle, projectConfig } from "../src/project/config/index.ts";
import { say } from "./language.mjs";

/**
 * Le fichier d'une page publique. Cloudflare sert /fr.html à l'adresse /fr, sans appeler le Worker,
 * et renvoie /fr.html et /fr/ vers /fr.
 */
export function pageFile(path) {
  return path === "/" ? "/index.html" : `${path}.html`;
}

/** L'adresse complète d'un chemin du site. */
const address = (path) => `https://${projectConfig.domain}${path}`;

/** Un texte, posé dans un attribut entre guillemets ou entre deux balises. */
function escaped(text) {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** La même page dans chaque langue, puis celle qui convient à toute autre : elle suit le navigateur. */
function translations(name) {
  const { pages, locales, fallbackLocale } = projectConfig;
  const version = (locale, language = locale) => ({ language, url: address(pages[name][locale].path) });
  return [...locales.map((locale) => version(locale)), version(fallbackLocale, "x-default")];
}

/**
 * Remplit un modèle de page. Un champ seul sur sa ligne peut recevoir plusieurs lignes, ou aucune
 * (un tableau) ; un champ inconnu arrête la construction.
 */
export function fill(template, fields) {
  return template
    .replace(/^([ \t]*)\{\{(\w+)\}\}\n/gm, (line, indent, name) => (Array.isArray(fields[name]) ? fields[name].map((each) => `${indent}${each}\n`).join("") : line))
    .replace(/\{\{(\w+)\}\}/g, (field, name) => {
      if (typeof fields[name] !== "string") throw new Error(say(`Champ inconnu dans un modèle de page : ${field}`, `Unknown field in a page template: ${field}`));
      return fields[name];
    });
}

/** Ce que le modèle public/index.html demande sur une page. Un aperçu de lien porte le nom du service : c'est aussi celui d'un secret. */
export function pageFields({ name, locale, path, description }) {
  const { name: service, preview } = projectConfig;
  return {
    lang: locale,
    robots: preview.indexed ? [] : ['<meta name="robots" content="noindex, nofollow" />'],
    name: escaped(service.display),
    title: escaped(pageTitle(name, locale)),
    description: escaped(description),
    url: address(path),
    translations: translations(name).map(({ language, url }) => `<link rel="alternate" hreflang="${language}" href="${url}" />`),
    image: address(preview.image),
    imageAlt: escaped(`${service.display}. ${preview.headline[projectConfig.fallbackLocale].join(" ")}`),
  };
}
