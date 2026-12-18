/**
 * Tout ce qui définit l'application, en un seul endroit typé.
 * Rien de ce qui suit ne s'écrit en dur ailleurs : on importe `projectConfig`.
 * Le domaine figure aussi dans wrangler.jsonc ; test/node/config.test.ts vérifie
 * que les deux concordent.
 */

const KIB = 1024;
const HOUR = 3600;

export const projectConfig = {
  /** Identifiant technique : nom du Worker et du dépôt. */
  id: "secret-share",

  /** Nom affiché et ses formes en français. Nom de travail, à confirmer. */
  name: {
    display: "Pli scellé",
    withArticle: "le Pli scellé",
  },
  tagline: "Un secret, une seule lecture.",
  lang: "fr",

  /** Domaine dédié. Reste en `.invalid` tant qu'il n'est pas acheté : le déploiement le refuse. */
  domain: "secret-share.invalid",

  /** Adresse publique du code source, affichée en pied de page une fois le dépôt publié. */
  sourceUrl: null as string | null,

  paths: {
    open: "/",
    create: "/new",
  },

  ttl: {
    defaultSeconds: 24 * HOUR,
    optionsSeconds: [1 * HOUR, 24 * HOUR, 7 * 24 * HOUR],
  },

  limits: {
    /** Texte en clair, en octets UTF-8 ; avec les 4 octets de longueur, il tient dans 64 Kio. */
    textMaxBytes: 64 * KIB - 4,
    /** Fichier en clair. */
    fileMaxBytes: 500 * 1000 * 1000,
    /** Essais d'ouverture (phrase de passe fausse) avant destruction du secret. */
    openAttempts: 5,
    /** Délai pour terminer l'envoi d'un fichier. */
    uploadWindowSeconds: 1 * HOUR,
    /** Validité du jeton de téléchargement, une fois le fichier ouvert. */
    downloadWindowSeconds: 15 * 60,
    /** Corps d'une requête JSON. */
    jsonBodyMaxBytes: 256 * KIB,
  },

  crypto: {
    /** Taille d'un bloc de fichier en clair. */
    recordBytes: 64 * KIB,
    /** Blocs par morceau envoyé à R2 : 128 blocs chiffrés font environ 8 Mio, au-dessus du minimum de 5 Mio. */
    partRecords: 128,
    /** Réglage recommandé par l'OWASP pour PBKDF2-HMAC-SHA256. */
    pbkdf2Iterations: 600_000,
    /** Plus petit palier de remplissage d'un texte. */
    textMinBucketBytes: 1 * KIB,
  },

  /** Préfixes des objets dans R2. */
  storage: {
    textPrefix: "t/",
    filePrefix: "f/",
  },
} as const;

export type ProjectConfig = typeof projectConfig;
