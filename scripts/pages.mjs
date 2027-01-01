// Les pages publiques vues de la construction : leur fichier, ce que leur <head> dit aux moteurs de
// recherche et aux aperçus de lien, et le plan du site. Tout part de `projectConfig.pages`.
import { pageTitle, projectConfig, publicPages } from "../src/project/config/index.ts";
import { say } from "./language.mjs";

/**
 * Le fichier d'une page publique. Cloudflare sert /fr.html à l'adresse /fr, sans appeler le Worker,
 * et renvoie /fr.html et /fr/ vers /fr.
 */
export function pageFile(path) {
  return path === "/" ? "/index.html" : `${path}.html`;
}

/**
 * Ce que Cloudflare sert à une adresse inconnue, avec le statut 404 (wrangler.jsonc) : il cherche ce
 * nom-là. Sur le site, c'est une copie de l'accueil, dont le script dit que l'adresse ne mène à rien.
 */
export const UNKNOWN_PAGE_FILE = "/404.html";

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

/**
 * Ce que les moteurs lisent sans deviner, sur l'accueil : le nom du site, que Google affiche au-dessus
 * de l'adresse, ses langues, qu'il est gratuit, et où est son code. Pas de fiche « application » : sans
 * notes d'utilisateurs, Google la dirait incomplète. Un navigateur n'exécute pas ce bloc : la CSP le laisse.
 */
function facts() {
  const { name, preview, creation, sourceUrl, locales, paths } = projectConfig;
  if (!preview.indexed) return [];
  const site = { "@type": "WebSite", name: name.display, url: address(paths.open), inLanguage: locales, isAccessibleForFree: creation === "public" };
  const code = { "@type": "SoftwareSourceCode", name: name.display, codeRepository: sourceUrl, license: `${sourceUrl}/blob/main/LICENSE` };
  const data = { "@context": "https://schema.org", "@graph": sourceUrl === null ? [site] : [site, code] };
  return [`<script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`];
}

/** L'image de l'aperçu, si ce site en a une, et la façon de la montrer. */
function previewImage(locale) {
  const { name, preview } = projectConfig;
  if (preview.image === null) return ['<meta name="twitter:card" content="summary" />'];
  const text = [`${name.display}.`, ...preview.headline[locale]].join(" ");
  return [
    `<meta property="og:image" content="${address(preview.image[locale])}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${escaped(text)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
}

/**
 * Ce que le modèle public/index.html demande sur une page. L'aperçu d'un lien porte le titre de la page, sauf
 * à l'accueil : celui d'un secret est le même, et ne dit que le nom du service.
 */
function pageFields({ name, locale, path, title, description }) {
  const { name: service, preview } = projectConfig;
  return {
    lang: locale,
    robots: preview.indexed ? [] : ['<meta name="robots" content="noindex, nofollow" />'],
    name: escaped(service.display),
    title: escaped(pageTitle(name, locale)),
    previewTitle: escaped(name === "home" ? service.display : title),
    description: escaped(description),
    url: address(path),
    translations: translations(name).map(({ language, url }) => `<link rel="alternate" hreflang="${language}" href="${url}" />`),
    image: previewImage(locale),
    facts: name === "home" ? facts() : [],
  };
}

/**
 * Chaque page publique, écrite : son fichier et son contenu, qui se lit sans script. `script` et `style`
 * sont les attributs qui y mènent, et `settings` ce que le script trouve avant lui dans la page.
 * `isTextPage` et `renderPage` viennent de src/client/plain.tsx, compilé.
 */
export function writtenPages({ template, script, style, settings = [], isTextPage, renderPage }) {
  const pages = publicPages().map((page) => {
    const program = isTextPage(page.name) ? [] : [...settings, `<script type="module" ${script}></script>`];
    return { file: pageFile(page.path), html: fill(template, { ...pageFields(page), script: program, style, content: renderPage(page.name, page.locale) }) };
  });
  const home = pages.find(({ file }) => file === pageFile(projectConfig.paths.open));
  return [...pages, { ...home, file: UNKNOWN_PAGE_FILE }];
}

/** Le plan du site : chaque page publique, avec l'adresse de ses autres langues. */
export function sitemap() {
  const urls = publicPages().flatMap(({ name, path }) => [
    "  <url>",
    `    <loc>${address(path)}</loc>`,
    ...translations(name).map(({ language, url }) => `    <xhtml:link rel="alternate" hreflang="${language}" href="${url}" />`),
    "  </url>",
  ]);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

/** La ligne de robots.txt qui mène au plan du site. */
export const sitemapLine = `Sitemap: ${address("/sitemap.xml")}`;
