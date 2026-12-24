/**
 * Les en-têtes de sécurité de chaque réponse, posés par le Worker et, pour les fichiers
 * servis sans lui, par dist/client/_headers (scripts/build.mjs). scripts/live-check.mjs
 * les compare un à un au site en ligne. Node lit ce fichier tel quel : l'extension de l'import
 * lui est nécessaire.
 */
import { projectConfig } from "../project/config/index.ts";

/**
 * Politique de sécurité de toutes les pages : rien qui ne vienne du domaine,
 * pas de script en ligne, pas d'insertion de HTML par chaîne (Trusted Types),
 * pas d'intégration dans un cadre, aucun formulaire envoyé ailleurs. `alsoAsked` :
 * les seules autres adresses que la page interroge ; le site public n'en a aucune.
 */
export function contentSecurityPolicy(alsoAsked: readonly string[] = []): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    ["connect-src 'self'", ...alsoAsked].join(" "),
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types 'none'",
  ].join("; ");
}

const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "camera=()",
  "geolocation=()",
  "gyroscope=()",
  "magnetometer=()",
  "microphone=()",
  "payment=()",
  "usb=()",
].join(", ");

export function securityHeaders(clearSiteData: boolean): Readonly<Record<string, string>> {
  return {
    "Content-Security-Policy": contentSecurityPolicy(),
    "Permissions-Policy": PERMISSIONS_POLICY,
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    // Les guillemets font partie de la valeur. « storage » emporte aussi un service worker.
    ...(clearSiteData ? { "Clear-Site-Data": '"cache", "storage"' } : {}),
  };
}

export const SECURITY_HEADERS = securityHeaders(projectConfig.clearSiteData);

/**
 * Le navigateur ne garde rien de la page : c'est elle qui désigne le script à exécuter. En
 * cache, elle ferait tourner l'ancien après une correction.
 */
export const PAGE_CACHE_CONTROL = "no-store, no-transform";

/**
 * Combien de temps garder un fichier servi. Ceux dont le nom suit le contenu (voir
 * scripts/build.mjs) se gardent un an sans rien redemander ; les autres (icônes, textes) sont
 * revalidés à chaque visite. « no-transform » demande à Cloudflare de ne rien réécrire, mais lui
 * interdit aussi de compresser. Le script et la feuille de style, qui pèsent trois fois moins une
 * fois compressés, s'en passent : la page connaît leur empreinte et en refuse toute autre version.
 * Une police est déjà compressée : il n'y a rien à y réécrire.
 */
export function assetCacheControl(path: string): string {
  const fingerprinted = /^\/assets\/[a-z/-]+-[0-9a-f]{16}\.(?:js|css|woff2)$/.test(path);
  return fingerprinted ? "max-age=31536000, immutable" : "no-cache, no-transform";
}

/** En HTTPS seulement : pendant deux ans, le navigateur ne demande plus jamais ce domaine en clair. */
export const HTTPS_ONLY_HEADERS: Readonly<Record<string, string>> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
};
