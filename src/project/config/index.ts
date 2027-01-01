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

  /** Nom affiché, le même dans toutes les langues. */
  name: {
    display: "Read Once Secret",
  },
  /**
   * Langues du site. La page prend la première que préfère le navigateur, sinon
   * `fallbackLocale` ; un bouton en haut de page passe à l'autre, et le choix est retenu.
   */
  locales: ["fr", "en"] as const,
  fallbackLocale: "en" as "fr" | "en",
  /**
   * Les pages publiques, celles que gardent les moteurs de recherche. Dans chaque langue, une page a
   * une adresse, un titre (complété du nom du site par `pageTitle`) et une phrase qui la résume. La
   * construction, le plan du site, les routes et le contrôle en ligne partent de cette liste : une page
   * de plus est une entrée ici, et un composant dans src/client/app/text-pages.tsx.
   *
   * L'adresse en `fallbackLocale` s'ouvre dans la langue du navigateur ; toute autre garde la sienne.
   * L'anglais n'a donc pas d'adresse où il soit sûr de rester : `/en` répéterait `/`, que les moteurs
   * lisent déjà en anglais et qui doit exister, puisque tout lien de secret y mène.
   */
  pages: {
    home: {
      fr: {
        path: "/fr",
        title: "Envoyer un mot de passe de façon sécurisée",
        description: "Collez un mot de passe ou déposez un fichier, puis envoyez le lien. Il s'ouvre une seule fois, puis le contenu est effacé. Gratuit, sans compte, chiffré de bout en bout.",
      },
      en: {
        path: "/",
        title: "Send a password with a secure one-time link",
        description: "Paste a password or drop a file, then send the link. It opens once, then the content is erased. Free, no account, end-to-end encrypted.",
      },
    },
    /** Demander un secret : obtenir un lien par lequel quelqu'un d'autre en envoie un. Seulement si la création est ouverte à tous (`isPublished`). */
    request: {
      fr: {
        path: "/fr/demande",
        title: "Demander un mot de passe à un client",
        description: "Envoyez un lien à votre client. Il y écrit son mot de passe ou y dépose un fichier, et nous ne pouvons rien lire. Gratuit, sans compte.",
      },
      en: {
        path: "/request",
        title: "Ask a client for a password securely",
        description: "Send your client a link. They type the password or drop a file there, and we can't read any of it. Free, no account needed.",
      },
    },
    /** Les mêmes questions posées à d'autres services. Publiée ou non : voir `comparison`. */
    compare: {
      fr: {
        path: "/fr/comparaison",
        title: "Quelle alternative à Onetime Secret choisir\u00a0?",
        description: "Qui peut lire ce que vous envoyez\u00a0? Notre service comparé à Password Pusher, 1time.io, Bitwarden Send et d'autres, avec la source de chaque réponse.",
      },
      en: {
        path: "/compare",
        title: "Onetime Secret alternatives compared",
        description: "Who can read what you send? We compared our service with Password Pusher, 1time.io, Bitwarden Send and others, with the source of every answer.",
      },
    },
    /** L'éditeur, un particulier, n'y est pas nommé : voir `legal`. */
    legal: {
      fr: {
        path: "/fr/mentions-legales",
        title: "Mentions légales",
        description: "Qui édite et héberge le service, ce qui y est interdit, comment signaler un lien, et ce qui est gardé.",
      },
      en: {
        path: "/legal",
        title: "Legal notice",
        description: "Who publishes and hosts the service, what it forbids, how to report a link, and what it keeps.",
      },
    },
    /** Ce que devient un mot de passe envoyé par une messagerie, et que faire à la place. */
    sentPassword: {
      fr: {
        path: "/fr/mot-de-passe-par-mail",
        title: "Peut-on envoyer un mot de passe par mail\u00a0?",
        description: "Il vaut mieux éviter. Voici combien de temps Gmail, Outlook, WhatsApp, Slack et Teams le gardent, comment l'effacer, et comment l'envoyer autrement.",
      },
      en: {
        path: "/password-by-email",
        title: "Is it safe to send a password by email or text?",
        description: "Not really. Here's how long Gmail, Outlook, WhatsApp, Slack and Teams keep it, how to delete it, and how to send it another way.",
      },
    },
    /** Comment vérifier soi-même un site de liens à usage unique, celui-ci compris, et ce qu'on ne peut pas vérifier. */
    trust: {
      fr: {
        path: "/fr/confiance",
        title: "Peut-on faire confiance à un site de liens à usage unique\u00a0?",
        description: "Ce que reçoit vraiment un site de ce genre, comment le vérifier vous-même, et ce que personne ne peut vous promettre.",
      },
      en: {
        path: "/trust",
        title: "Can you trust a one-time secret link?",
        description: "What a one-time link site really receives, how to check it yourself, and what nobody can promise you.",
      },
    },
  },

  /**
   * L'aperçu qu'affiche une messagerie ou un réseau quand on y colle l'adresse du site, ou
   * celle d'un secret : le fragment, où est la clé, ne quitte jamais le navigateur, donc
   * l'aperçu montre toujours la page d'accueil.
   */
  preview: {
    /** Une image de 1200 × 630 par langue, servie à la racine. « pnpm preview-image » les redessine. */
    image: { fr: "/og-fr.png", en: "/og.png" },
    /** Son titre : celui de l'accueil. */
    headline: {
      fr: ["Envoyez un mot de passe", "sans le laisser traîner."],
      en: ["Send a password", "as a link that opens once."],
    } as Record<"fr" | "en", readonly [string, string]>,
    /**
     * Les moteurs de recherche peuvent-ils garder la page ? Oui : le service est lancé. À
     * `false`, la page leur demande de l'ignorer. robots.txt les laisse la lire dans les deux
     * cas, sans quoi ils ne verraient pas cette consigne, ni Slack ou LinkedIn l'aperçu.
     */
    indexed: true as boolean,
  },

  /** Domaine dédié. Reste en `.invalid` tant qu'il n'est pas acheté : le déploiement le refuse. */
  domain: "readoncesecret.com",

  /** Adresse publique du code source, affichée sur la page une fois le dépôt publié. */
  sourceUrl: "https://github.com/ronael/secret-share" as string | null,

  /**
   * La page où offrir un café à qui tient le service. Le lien est au pied de l'accueil et des pages à lire,
   * jamais sur l'écran d'un lien : qui ouvre un secret, ou répond à une demande, croirait devoir payer. `null`
   * le retire du site. Si cette page ferme un jour, un autre pourrait en reprendre le nom : remettre `null`, et
   * retirer aussi son adresse des README et de `.github/FUNDING.yml`.
   */
  supportUrl: "https://buymeacoffee.com/ronael" as string | null,

  /** Ce que les pages donnent à vérifier dans ce dépôt ; un test s'assure que chaque fichier existe. */
  evidence: {
    /** Le test où plusieurs visiteurs ouvrent le même lien au même instant. */
    singleReadTest: "test/worker/single-read.test.ts",
    /** Le contrôle quotidien du site en ligne : GitHub montre à tous chacun de ses passages. */
    dailyCheck: "integrity.yml",
    /** Le mode d'emploi pour comparer sa propre visite au code publié, dans chaque langue. */
    visitCheck: { fr: "docs/security.fr.md#vérifier-sa-visite", en: "docs/security.md#check-your-own-visit" },
  },

  /**
   * Adresse où signaler un lien abusif, affichée en bas de chaque page. Tant qu'elle
   * manque, le déploiement refuse la création ouverte à tous : personne, pas même
   * vous, ne peut lire ce qui est déposé, et seul un signalement permet d'agir.
   */
  contact: {
    abuse: "abuse@readoncesecret.com" as string | null,
    /**
     * Fin de validité de /.well-known/security.txt, où un chercheur cherche d'abord comment
     * signaler une faille (RFC 9116 : moins d'un an). Fixe, pour que la construction reste la
     * même d'un jour à l'autre ; un test échoue un mois avant : il suffit alors de la repousser.
     */
    securityTxtExpires: "2027-12-01T00:00:00.000Z",
  },

  /**
   * Qui peut créer un secret. « public » : tout le monde, depuis la page d'accueil,
   * dans la limite de `limits.creationsPerMinute` par adresse IP. « private » :
   * seulement les personnes admises par Cloudflare Access sur /new ; la page
   * d'accueil propose alors l'essai local et le code source.
   */
  creation: "public" as "private" | "public",

  /**
   * Publier la comparaison avec d'autres services (src/project/comparison.ts) : la page
   * `pages.compare`, et le tableau court de l'accueil. Elle parle de readoncesecret.com : une autre
   * instance la retire en écrivant `false`. Une création réservée la retire aussi (`isPublished`).
   */
  comparison: true as boolean,

  /** Où s'ouvre tout lien de secret, et où l'on crée si la création est réservée. Les autres adresses sont dans `pages`. */
  paths: {
    open: "/",
    create: "/new",
  },

  /**
   * Mentions légales (`pages.legal`). L'éditeur, un particulier, garde l'anonymat que la loi
   * pour la confiance dans l'économie numérique permet à qui édite à titre non professionnel :
   * il a donné son identité à l'hébergeur, et la page ne publie que celle de l'hébergeur.
   */
  legal: {
    /** L'hébergeur, tel que le nomme son contrat en libre-service (cloudflare.com/terms, § 20). */
    host: {
      name: "Cloudflare, Inc.",
      street: "101 Townsend St.",
      city: "San Francisco, CA 94107",
      /** Le numéro que Cloudflare publie pour les États-Unis (cloudflare.com/overview). */
      phone: "+1 888 993 5273",
      privacyPolicy: "https://www.cloudflare.com/privacypolicy/",
    },
  },

  ttl: {
    defaultSeconds: 24 * HOUR,
    optionsSeconds: [1 * HOUR, 24 * HOUR, 7 * 24 * HOUR],
  },

  limits: {
    /**
     * Texte en clair, en octets UTF-8. Un compte rond pour l'affichage (« 64 Ko ») ;
     * avec ses 4 octets de longueur, il tient dans `crypto.textPaddedBytes`.
     */
    textMaxBytes: 64_000,
    /** Fichier en clair : de quoi passer un document ou une archive, pas d'en faire un hébergeur de vidéos. */
    fileMaxBytes: 100 * 1000 * 1000,
    /** Fichiers réunis dans une archive : au-delà, la page peinerait à en tenir la liste. */
    archiveMaxFiles: 500,
    /**
     * Créations par minute et par adresse IP, quand la création est ouverte à tous.
     * Le compteur est réglé dans wrangler.jsonc ; test/node/config.test.ts vérifie l'accord.
     */
    creationsPerMinute: 10,
    /**
     * Plafond de tout le service, par jour UTC : secrets et demandes de secret créés, et
     * volume chiffré des fichiers. Un abus réparti sur beaucoup d'adresses IP bute dessus,
     * et la facture reste bornée : jamais plus de neuf journées de dépôts à la fois. Le
     * nombre de créations tient dans l'offre gratuite de Cloudflare, ce que vérifie
     * test/node/config.test.ts.
     */
    daily: {
      creations: 3_000,
      bytes: 20 * 1000 * 1000 * 1000,
    },
    /**
     * Ce qu'un morceau de fichier compte au moins dans ce volume, si petit soit-il. Il coûte les
     * mêmes écritures qu'un gros, et l'offre gratuite les limite : sans ce plancher, un script qui
     * renverrait sans fin quelques octets les épuiserait, et plus aucun secret ne s'ouvrirait.
     */
    countedPartMinBytes: 2 * 1000 * 1000,
    /**
     * Ce qu'une même connexion peut prendre de cette journée, quand la création est ouverte à tous :
     * sans cela, une seule la fermerait à tout le monde. `from` : la part du plafond déjà prise, de 0
     * à 1, à partir de laquelle `share` s'applique ; avant la première, rien n'est compté. Un texte ou
     * une demande prend une place, un fichier une aussi, et une de plus par morceau envoyé : 13 pour
     * 100 Mo. À relever avec le plafond : pour 20 000 créations, 200, 50 et 10.
     */
    lineShares: [
      { from: 0.1, share: 30 },
      { from: 0.5, share: 10 },
      { from: 0.75, share: 5 },
    ],
    /** Morceaux qu'un fichier commencé peut envoyer au-delà de cette part : les 12 d'un fichier de 100 Mo, et quelques renvois. */
    linePartsBeyondShare: 15,
    /**
     * Requêtes du jour, comptées à peu près. L'offre gratuite de Cloudflare en permet autant au Worker
     * et autant aux Durable Objects, puis plus rien ne répond jusqu'à minuit UTC, pas même l'ouverture
     * d'un secret. Quand elles s'accumulent, les règles qui suivent se durcissent d'elles-mêmes, puis se
     * relâchent. Avec l'offre payante, relevez `perDay` : le reste suit.
     */
    calls: {
      perDay: 100_000,
      /**
       * Écritures que prend au plus ce compte en un jour. Une requête sur 250, tirée au sort, se signale au
       * compteur du jour, et y compte pour les 250 : les écrire une à une épuiserait les écritures du jour.
       */
      reports: 400,
      /**
       * Un secret demande plus aux Durable Objects qu'au Worker : ses alarmes, et ce que son objet et le compteur
       * du jour se disent. Ces requêtes-là se comptent d'avance, dans ce qui s'écrit déjà à sa création et à chaque
       * morceau de fichier : le total vaut pour la limite qui cédera la première. test/worker/calls.test.ts les mesure.
       */
      onlyObjects: { perCreation: 4, perPart: 2 },
      /** Part du jour à partir de laquelle on ne crée plus rien : le reste sert à ouvrir ce qui est déjà parti. */
      closesAt: 0.9,
      /**
       * La plus longue pause que peut prendre, entre deux questions, qui attend une réponse à sa demande.
       * `from` : la part du jour qui serait prise à minuit, à ce rythme. En dessous, chacun garde le sien :
       * une minute au plus pour l'outil, un quart d'heure pour la page. Un millier de personnes peuvent
       * ainsi attendre toute la journée ; sans cela, soixante-dix suffiraient à fermer le service.
       */
      pauses: [
        { from: 0.4, seconds: 5 * 60 },
        { from: 0.6, seconds: 15 * 60 },
        { from: 0.8, seconds: 1 * HOUR },
      ],
      /** Le jour ne compte jamais pour moins que cette part, soit quatre heures : juste après minuit, quelques requêtes passeraient pour une foule. */
      shortestDay: 1 / 6,
    },
    /**
     * Vie d'une demande de secret : le temps d'attendre une réponse, puis de la lire. C'est
     * aussi la durée de vie du secret qui y répond, donc l'une de `ttl.optionsSeconds`.
     */
    requestSeconds: 7 * 24 * HOUR,
    /** Essais d'ouverture (phrase de passe fausse) avant destruction du secret. */
    openAttempts: 5,
    /**
     * Dépôts d'un double de la clé d'une demande et essais de sa phrase de passe, bons compris : chacun
     * écrit, et une seule demande suffirait sinon à un script pour épuiser les écritures du jour. De quoi
     * y revenir dix fois par jour pendant ses deux semaines.
     */
    spareKeyUses: 140,
    /** Délai pour terminer l'envoi d'un fichier. */
    uploadWindowSeconds: 1 * HOUR,
    /**
     * Envois permis pour un fichier, par morceau et en moyenne : de quoi reprendre
     * après des coupures (le navigateur essaie trois fois), pas de quoi en faire sans
     * fin, puisque chaque envoi est une opération facturée par R2.
     */
    sendsPerPart: 5,
    /**
     * Délai pour recevoir en entier un secret ouvert, au moins. Si la connexion lâche, la
     * page qui l'a ouvert peut recommencer jusque-là ; ensuite, le contenu est effacé.
     */
    receiveWindowSeconds: 15 * 60,
    /**
     * Le débit le plus lent pour lequel ce délai suffit encore : un gros fichier reçoit le
     * temps de se télécharger à cette vitesse, soit 27 minutes pour 100 Mo.
     */
    receiveBitsPerSecond: 500_000,
    /**
     * Durée pendant laquelle le serveur sait encore pourquoi un secret n'est plus là,
     * pour le dire à un destinataire tardif. Ensuite, il n'en reste rien.
     */
    tombstoneSeconds: 30 * 24 * HOUR,
    /**
     * Jours pendant lesquels le service garde ses totaux (secrets créés, demandes de secret,
     * volume, façon dont les secrets se terminent, erreurs du service), sans rien qui désigne un
     * secret ou une personne : de quoi comparer les trente derniers jours aux trente d'avant, sur
     * le tableau de bord. Les mentions légales l'annoncent.
     */
    totalsDays: 60,
    /**
     * Erreurs que le service compte au plus en un jour. Chacune coûte une écriture : une
     * panne qui dure n'épuise pas celles dont le reste a besoin, et à ce nombre, le tableau de bord
     * en sait assez.
     */
    countedFailures: 500,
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
    /** En dessous, la création conseille une phrase de passe plus longue, sans l'imposer. */
    passphraseAdvisedLength: 8,
    /**
     * Tout texte est complété jusqu'à cette taille avant d'être chiffré : un code de
     * quatre chiffres et une page entière donnent un chiffré de même longueur.
     */
    textPaddedBytes: 64 * KIB,
  },

  /**
   * À allumer après une intrusion seulement (docs/security.fr.md, « Après une intrusion ») : chaque
   * réponse demande alors au navigateur d'effacer ce que le site y a laissé, donc ce qu'une page
   * piégée y aurait gardé. Le reste du temps, il y perdrait son cache et la langue choisie.
   */
  clearSiteData: false as boolean,

  /** Préfixes des objets dans R2. */
  storage: {
    textPrefix: "t/",
    filePrefix: "f/",
  },
} as const;

export type ProjectConfig = typeof projectConfig;
export type PageName = keyof ProjectConfig["pages"];

/** Une page publique, dans une langue. */
export interface PublicPage {
  readonly name: PageName;
  readonly locale: ProjectConfig["locales"][number];
  readonly path: string;
  readonly title: string;
  readonly description: string;
}

/**
 * Le titre entier d'une page publique, le même dans son fichier et dans l'onglet. À l'accueil, le nom
 * d'abord : un lien de secret s'ouvre à la même adresse, et son onglet commence ainsi par le nom du
 * site, le temps que le script y mette le sien.
 */
export function pageTitle(page: PageName, locale: PublicPage["locale"]): string {
  const name = projectConfig.name.display;
  const { title } = projectConfig.pages[page][locale];
  return page === "home" ? `${name} · ${title}` : `${title} · ${name}`;
}

/**
 * Cette page est-elle servie ? Quand la création est réservée, personne ne pourrait répondre à une
 * demande, et la comparaison dirait à tort qu'on envoie d'ici sans compte.
 */
export function isPublished(name: PageName): boolean {
  const { creation, comparison } = projectConfig;
  if (name === "compare") return comparison && creation === "public";
  return name !== "request" || creation === "public";
}

/** Les pages publiques à plat, une par adresse. Le typage refuse une page à qui il manque une langue. */
export function publicPages(): readonly PublicPage[] {
  const pages: Record<PageName, Record<PublicPage["locale"], Omit<PublicPage, "name" | "locale">>> = projectConfig.pages;
  const names = (Object.keys(pages) as PageName[]).filter(isPublished);
  return names.flatMap((name) => projectConfig.locales.map((locale) => ({ name, locale, ...pages[name][locale] })));
}

/**
 * Le tableau de bord privé (src/dashboard) : un autre Worker, à sa propre adresse, qu'ouvre une
 * seule passkey. Le site public n'importe pas cet objet, et rien n'en reste dans ses fichiers, tant
 * qu'il ne contient aucun calcul : d'où ses durées écrites en clair.
 */
export const dashboardConfig = {
  /** Nom du Worker et adresse, les mêmes que dans wrangler.dashboard.jsonc. */
  id: "secret-share-dashboard",
  domain: "dashboard.readoncesecret.com",
  /** Une fois la passkey montrée, le temps que ce navigateur reste admis : 7 jours. */
  sessionSeconds: 604_800,
  /** Durée de vie du lien qui crée la passkey (`pnpm passkey`) : 1 heure. Il ne sert qu'une fois. */
  setupLinkSeconds: 3_600,
  /** Le workflow des tests, à côté de `projectConfig.evidence.dailyCheck`. */
  testsWorkflow: "ci.yml",
  /** À partir de quand le tableau de bord demande qu'on regarde. */
  alerts: {
    /** Part du plafond du jour déjà prise, en créations ou en volume. */
    budgetShare: 0.8,
    /** Sans contrôle quotidien depuis tout ce temps : GitHub les lance avec des heures de retard, mais chaque jour. */
    checkHours: 36,
    /** Une journée compte pour inhabituelle à ce nombre de fois la journée ordinaire… */
    unusualTimes: 3,
    /** … et à partir de ce nombre de secrets, pour qu'un petit service ne s'alarme pas de dix envois. */
    unusualCreations: 100,
    /** Secrets détruits en un jour après trop d'essais : quelqu'un essaie peut-être des phrases de passe. */
    attempts: 5,
    /**
     * Erreurs du service en un jour, une par action qu'un visiteur n'a pas pu faire. En deçà, un point à surveiller, pas une
     * alerte : une erreur isolée n'est pas une panne, et comme un navigateur essaie trois fois
     * d'envoyer un morceau de fichier, une seule personne, au mauvais moment, en compte déjà trois.
     */
    failures: 5,
  },
} as const;

/**
 * L'outil en ligne de commande (src/cli), construit dans dist/cli comme un paquet npm prêt à
 * publier. Le site n'importe pas cet objet non plus : il reste hors de ses fichiers.
 */
export const cliConfig = {
  /** Le nom du paquet, et la commande qu'on tape. */
  command: "readonce",
  /** À augmenter à chaque publication : npm n'accepte jamais deux fois la même. */
  version: "0.1.1",
  /** Ce que npm affiche dans ses résultats de recherche. */
  description: "Send or request a password, a text or a file through a link that works only once, encrypted on your computer.",
  /** Les variables d'environnement qu'il lit, pour les scripts et pour qui héberge son instance. */
  env: {
    passphrase: "READONCE_PASSPHRASE",
    site: "READONCE_SITE",
  },
} as const;

/**
 * Mise en production (scripts/deploy.mjs, .github/workflows/deploy.yml). Le navigateur
 * n'importe pas cet objet : il reste hors du code servi.
 */
export const deployConfig = {
  /** Dépôt GitHub « propriétaire/nom » d'où part la mise en ligne, et dont la CI doit être verte. */
  githubRepo: "ronael/secret-share" as string | null,
  /** Le workflow qui met en ligne, et celui qui donne au tableau de bord le lien d'une passkey. */
  workflow: "deploy.yml",
  passkeyWorkflow: "passkey.yml",
  /**
   * L'environnement GitHub qui garde le jeton Cloudflare. Il ne le donne qu'à ces deux workflows,
   * sur main, après l'approbation de la personne qui tient le service.
   */
  environment: "production",
} as const;
