/**
 * Ce qui distingue ce site d'un autre qui fait tourner le même code : son nom, son adresse, qui en
 * répond, et ce qui n'est vrai que de lui. Tout le reste est dans index.ts, qui reprend ces valeurs
 * dans `projectConfig` : c'est lui qu'on importe, jamais ce fichier.
 *
 * Ces valeurs sont celles du site officiel. Une copie en ligne sur Cloudflare y écrit les siennes
 * (docs/deploy.fr.md). Le service installé sur une machine ordinaire les reçoit, lui, à son démarrage :
 * sa construction met src/server/instance.ts à la place de ce fichier.
 */

/** L'hébergeur, tel que le nomment ses conditions. */
interface Host {
  readonly name: string;
  readonly street: string;
  readonly city: string;
  readonly phone: string;
  readonly privacyPolicy: string;
}

export interface Instance {
  /** Nom affiché, le même dans toutes les langues. */
  readonly name: string;

  /**
   * Le logo en haut des pages. L'œil fermé à clé est celui du site officiel : il dit à un visiteur
   * qu'il est chez lui. Tout autre site montre un cadenas.
   */
  readonly logo: "eye" | "padlock";

  /** Domaine dédié. Reste en `.invalid` tant qu'il n'est pas acheté : la mise en ligne le refuse. */
  readonly domain: string;

  /** Adresse publique du code source, affichée sur la page une fois le dépôt publié. */
  readonly sourceUrl: string | null;

  /**
   * La page où offrir un café à qui tient le service ; `null` : le site n'en dit rien. Le lien est au pied de
   * l'accueil et des pages à lire, jamais sur l'écran d'un lien : qui ouvre un secret, ou répond à une demande,
   * croirait devoir payer. Si cette page ferme un jour, un autre pourrait en reprendre le nom : remettre `null`,
   * et retirer aussi son adresse des README et de `.github/FUNDING.yml`.
   */
  readonly supportUrl: string | null;

  /**
   * Le site part-il du dépôt `sourceUrl`, qui le compare chaque jour à son code ? À `false`, les pages
   * disent seulement quel logiciel les fait tourner : aucune ne parle de contrôle, ni n'invite à
   * vérifier ce site dans un dépôt qui ne sait rien de lui.
   */
  readonly checked: boolean;

  /**
   * Adresse où signaler un lien abusif, affichée en bas de chaque page. Tant qu'elle
   * manque, la mise en ligne refuse la création ouverte à tous : personne, pas même
   * vous, ne peut lire ce qui est déposé, et seul un signalement permet d'agir.
   */
  readonly contact: string | null;

  /**
   * Qui répond du site, une personne ou une organisation, que nomment les mentions légales. `null` : un
   * particulier, qui garde l'anonymat que la loi pour la confiance dans l'économie numérique permet à
   * qui édite à titre non professionnel. Il a donné son identité à l'hébergeur, et la page ne publie
   * que celle de l'hébergeur.
   */
  readonly operator: string | null;

  /** L'adresse de ses propres mentions légales : une organisation doit y dire plus que son nom. */
  readonly legalUrl: string | null;

  /** L'hébergeur, que nomment les mentions légales. `null` : le service tourne sur la machine de qui en répond. */
  readonly host: Host | null;

  /** Les pages disent-elles que le service est gratuit ? */
  readonly free: boolean;

  /**
   * Publier les deux pages à lire, `pages.sentPassword` et `pages.trust` : elles disent ce que l'auteur
   * du site officiel a lu, essayé, et promet.
   */
  readonly guides: boolean;

  /**
   * Publier la comparaison avec d'autres services (src/project/comparison.ts) : la page
   * `pages.compare`, et le tableau court de l'accueil. Elle parle du site officiel : une autre
   * instance la retire en écrivant `false`. Une création réservée la retire aussi (`isPublished`).
   */
  readonly comparison: boolean;

  /**
   * Les moteurs de recherche peuvent-ils garder les pages ? À `false`, elles leur demandent de les
   * ignorer. robots.txt les laisse les lire dans les deux cas, sans quoi ils ne verraient pas cette
   * consigne, ni Slack ou LinkedIn l'aperçu.
   */
  readonly indexed: boolean;

  /**
   * L'aperçu d'un lien montre une image de 1200 × 630, une par langue, servie à la racine. Elle porte le
   * nom et le logo : « pnpm preview-image » les redessine. `null` : un aperçu sans image.
   */
  readonly previewImage: { readonly fr: string; readonly en: string } | null;

  /**
   * Qui peut créer un secret. « public » : tout le monde, depuis la page d'accueil,
   * dans la limite de `limits.creationsPerMinute` par adresse IP. « private » :
   * seulement les personnes admises par Cloudflare Access sur /new ; la page
   * d'accueil propose alors l'essai local et le code source.
   */
  readonly creation: "private" | "public";

  /**
   * Plafond de tout le service, par jour UTC : secrets et demandes de secret créés, et
   * volume chiffré des fichiers. Un abus réparti sur beaucoup d'adresses IP bute dessus,
   * et la facture reste bornée : jamais plus de neuf journées de dépôts à la fois. Le
   * nombre de créations tient dans l'offre gratuite de Cloudflare, ce que vérifie
   * test/node/config.test.ts.
   */
  readonly daily: { readonly creations: number; readonly bytes: number };

  /** Requêtes que le service peut recevoir en un jour : voir `limits.calls`. Ici, celles de l'offre gratuite de Cloudflare ; avec l'offre payante, relevez ce nombre. */
  readonly callsPerDay: number;
}

export const instance: Instance = {
  name: "Read Once Secret",
  logo: "eye",
  domain: "readoncesecret.com",
  sourceUrl: "https://github.com/ronael/secret-share",
  supportUrl: "https://buymeacoffee.com/ronael",
  checked: true,
  contact: "abuse@readoncesecret.com",
  operator: null,
  legalUrl: null,
  // Comme le nomme son contrat en libre-service (cloudflare.com/terms, § 20).
  host: {
    name: "Cloudflare, Inc.",
    street: "101 Townsend St.",
    city: "San Francisco, CA 94107",
    // Le numéro que Cloudflare publie pour les États-Unis (cloudflare.com/overview).
    phone: "+1 888 993 5273",
    privacyPolicy: "https://www.cloudflare.com/privacypolicy/",
  },
  free: true,
  guides: true,
  comparison: true,
  indexed: true,
  previewImage: { fr: "/og-fr.png", en: "/og.png" },
  creation: "public",
  daily: { creations: 3_000, bytes: 20 * 1000 * 1000 * 1000 },
  callsPerDay: 100_000,
};
