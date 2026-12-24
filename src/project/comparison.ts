/**
 * La comparaison avec les autres services, telle que la montrent l'accueil et la page de comparaison.
 * Ce sont des faits sur des tiers, lus un jour donné : ils vivent à part des textes de ces pages,
 * chacun avec l'adresse où il a été lu.
 *
 * Corriger une réponse : rouvrir sa source, changer la réponse dans les deux langues, et l'adresse si
 * la page a bougé. Après avoir tout relu, changer aussi `CHECKED_ON`. Les règles : les mêmes questions
 * pour tous, y compris celles où nous perdons ; « non trouvé » quand on a cherché sans trouver, jamais
 * « non » ; ni adjectif, ni prix, ni logo ; « parmi ces services », jamais « le seul ».
 */
import { projectConfig } from "./config/index";

type Locale = (typeof projectConfig.locales)[number];

/** Le même texte dans chaque langue du site. */
type Wording = Readonly<Record<Locale, string>>;

/** Un fait, et l'adresse où il se lit. */
export interface Fact extends Wording {
  /** Du code se cite à une version précise : sans cela, la ligne citée bougerait. */
  source: string;
}

interface Answer extends Fact {
  /** Sur l'accueil, quand la réponse entière y serait trop longue. */
  short?: Wording;
}

interface Question extends Wording {
  /** L'accueil la pose aussi. */
  home?: true;
  short?: Wording;
}

/** Le jour où toutes les réponses ont été lues. Écrit, et non calculé : la date est celle d'une lecture. */
export const CHECKED_ON = { day: "2026-12-23", fr: "23\u00a0décembre 2026", en: "23\u00a0December 2026" };

/** Ce qu'on demande à chaque service. */
export type QuestionId = "key" | "free" | "reads" | "drop" | "preview" | "check" | "lifetime" | "request" | "record";

/** Les mêmes questions pour tous, dans l'ordre où on se les pose. */
export const QUESTIONS: Readonly<Record<QuestionId, Question>> = {
  key: { fr: "Qui a la clé de ce que j'envoie\u00a0?", en: "Who holds the key to what I send?", home: true },
  free: { fr: "Sans compte et sans payer, que peut-on envoyer\u00a0?", en: "Without an account or paying, what can you send?", home: true },
  reads: { fr: "Combien de fois le lien s'ouvre-t-il\u00a0?", en: "How many times does the link open?" },
  drop: { fr: "Et si la connexion coupe pendant l'ouverture\u00a0?", en: "What if the connection drops while opening?", home: true },
  preview: { fr: "Un aperçu automatique (Slack, WhatsApp) peut-il ouvrir le secret avant vous\u00a0?", en: "Can an automatic preview (Slack, WhatsApp) open the secret before you?" },
  check: { fr: "Peut-on vérifier que le site envoie bien le code publié\u00a0?", en: "Can you check that the site sends the published code?" },
  lifetime: { fr: "Combien de temps le lien peut-il attendre\u00a0?", en: "How long can the link wait?", home: true },
  request: { fr: "Peut-on demander un secret à quelqu'un\u00a0?", en: "Can you ask someone for a secret?" },
  record: { fr: "Depuis quand, et audité par qui\u00a0?", en: "Since when, and audited by whom?", home: true, short: { fr: "Depuis quand\u00a0?", en: "Since when?" } },
};

export interface Service {
  name: string;
  url: string;
  /** Ce que c'est. */
  kind: Wording;
  /** Le tableau court de l'accueil le montre aussi. */
  home?: true;
  answers: Record<QuestionId, Answer>;
}

const OUR_CODE = "https://github.com/ronael/secret-share/blob/badeb2e2f9f0d0f9650fc9012ca2faedd762b0ed";
const OUR_DOCS = "https://github.com/ronael/secret-share/blob/main/docs";
const ONE_TIME_IO_CODE = "https://github.com/shingrus/1time.io/blob/b905045f61a0a3cb18885ac7f27465e740030279";
const ONETIME_SECRET_CODE = "https://github.com/onetimesecret/onetimesecret/blob/1e3b38ae5947eed97c1e450dccf8fc5c7eeb4828";
const PASSWORD_PUSHER_CODE = "https://github.com/pglombardo/PasswordPusher/blob/bca191975ea5fa617eca34f582a2251630ea0b62";
const SCRT_LINK_CODE = "https://github.com/stophecom/scrt-link-v2/blob/393cd688ed8c4bfffe3e01249cbcf77d5a382d52";
const PRIVATEBIN_CODE = "https://github.com/PrivateBin/PrivateBin/blob/4c8c0e03054d236fec3c9aea92c5980bbc70e25b";
const YOPASS_CODE = "https://github.com/jhaals/yopass/blob/1608f36a4d8241b24c6477e0f2eb1bac59cb3cc1";
const SEND_CODE = "https://github.com/timvisee/send/blob/28669473202fa5e933b401c3bb5adec9c8701bb5";
const CRYPTGEON_CODE = "https://github.com/cupcakearmy/cryptgeon/blob/40f35595337a6008afd41cd834b8eb4e8644f956";
const PRIVSEND_CODE = "https://github.com/hannu64/privsend-client/blob/3e1d991cb926d56ac8398afe1e28148f07c6f1d2";

/** Le nôtre, puis les services en ligne, les gestionnaires de mots de passe et les logiciels à installer, chacun par ordre alphabétique. */
export const SERVICES: readonly Service[] = [
  {
    name: projectConfig.name.display,
    url: `https://${projectConfig.domain}/`,
    kind: { fr: "Service en ligne gratuit", en: "Free online service" },
    home: true,
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le service",
        en: "Whoever has the link, not the service",
        source: `${OUR_CODE}/docs/security.md?plain=1#L5-L7`,
      },
      free: {
        fr: "Un texte, ou 100\u00a0Mo de fichiers",
        en: "Text, or 100\u00a0MB of files",
        source: `${OUR_DOCS}/security.md#open-to-everyone`,
      },
      reads: {
        fr: "Une seule fois, toujours",
        en: "Once, always",
        source: `${OUR_CODE}/src/worker/secret-box.ts#L346-L382`,
      },
      drop: {
        fr: "La même page peut redemander pendant 15\u00a0minutes",
        en: "The same page can ask again for 15\u00a0minutes",
        source: `${OUR_CODE}/docs/security.md?plain=1#L9`,
      },
      preview: {
        fr: "Non\u00a0: il faut cliquer",
        en: "No: someone has to click",
        source: `${OUR_CODE}/src/worker/index.ts#L201-L223`,
      },
      check: {
        fr: "Oui\u00a0: méthode publiée et fichiers signés",
        en: "Yes: published method and signed files",
        source: `${OUR_CODE}/docs/security.md?plain=1#L68-L91`,
      },
      lifetime: {
        fr: "7\u00a0jours",
        en: "7\u00a0days",
        source: `${OUR_CODE}/src/project/config/index.ts#L115-L118`,
      },
      request: {
        fr: "Oui, gratuitement et sans compte\u00a0: un texte ou des fichiers",
        en: "Yes, free and without an account: text or files",
        source: `${OUR_DOCS}/security.md#asking-for-a-secret`,
      },
      record: {
        fr: "Depuis le 23\u00a0décembre 2026\u00a0; aucun audit indépendant",
        en: "Since 23\u00a0December 2026; no independent audit",
        source: "https://github.com/ronael/secret-share/tree/deploy-20261223-1857",
        short: { fr: "Décembre 2026, aucun audit indépendant", en: "December 2026, no independent audit" },
      },
    },
  },
  {
    name: "1time.io",
    url: "https://1time.io/",
    kind: { fr: "Service en ligne gratuit", en: "Free online service" },
    home: true,
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le service",
        en: "Whoever has the link, not the service",
        source: "https://1time.io/",
      },
      free: {
        fr: "Un texte, ou 250\u00a0Mo de fichiers",
        en: "Text, or 250\u00a0MB of files",
        source: "https://1time.io/secure-file-sharing/",
      },
      reads: {
        fr: "Une fois par défaut\u00a0; jusqu'à 10 au choix",
        en: "Once by default; up to 10, your choice",
        source: "https://1time.io/",
      },
      drop: {
        fr: "Perdu, sauf si vous aviez permis plusieurs lectures",
        en: "Lost, unless you allowed more than one view",
        source: `${ONE_TIME_IO_CODE}/backend/storage.go#L740-L749`,
      },
      preview: {
        fr: "Non\u00a0: il faut cliquer",
        en: "No: someone has to click",
        source: "https://1time.io/",
      },
      check: {
        fr: "Pas de méthode trouvée\u00a0; l'archive mise en ligne est publiée",
        en: "No method found; the deployed archive is published",
        source: "https://github.com/shingrus/1time.io/releases/tag/deploy",
      },
      lifetime: {
        fr: "30\u00a0jours",
        en: "30\u00a0days",
        source: "https://1time.io/",
      },
      request: {
        fr: "Oui, gratuitement et sans compte\u00a0: un texte",
        en: "Yes, free and without an account: text only",
        source: "https://1time.io/request-password-securely/",
      },
      record: {
        fr: "Code publié depuis 2018\u00a0; audit indépendant non trouvé",
        en: "Public code since 2018; no independent audit found",
        source: `${ONE_TIME_IO_CODE}/LICENSE#L3`,
        short: { fr: "2018, pour son code public", en: "2018, for its public code" },
      },
    },
  },
  {
    name: "Onetime Secret",
    url: "https://onetimesecret.com/",
    kind: { fr: "Service en ligne, gratuit ou payant", en: "Online service, free or paid" },
    home: true,
    answers: {
      key: {
        fr: "Le service\u00a0: il chiffre sur son serveur",
        en: "The service: it encrypts on its server",
        source: `${ONETIME_SECRET_CODE}/docs/architecture/encryption-at-rest-dpa-audit.md?plain=1#L34`,
      },
      free: {
        fr: "Un texte\u00a0; pas de fichier",
        en: "Text only, no files",
        source: "https://onetimesecret.com/en/about",
      },
      reads: {
        fr: "Une seule fois",
        en: "Once",
        source: "https://docs.onetimesecret.com/en/share/what-recipients-see",
      },
      drop: {
        fr: "Perdu\u00a0: il faut un nouveau lien",
        en: "Lost: a new link is needed",
        source: `${ONETIME_SECRET_CODE}/docs/adr/adr-019-at-most-once-secret-reveal.md?plain=1#L73-L76`,
      },
      preview: {
        fr: "Non\u00a0: il faut cliquer",
        en: "No: someone has to click",
        source: "https://docs.onetimesecret.com/en/share/what-recipients-see",
      },
      check: {
        fr: "Pas de méthode trouvée",
        en: "No method found",
        source: "https://github.com/onetimesecret/onetimesecret/tree/1e3b38ae5947eed97c1e450dccf8fc5c7eeb4828",
      },
      lifetime: {
        fr: "7\u00a0jours\u00a0; 14 avec un compte gratuit, 30 en payant",
        en: "7\u00a0days; 14 with a free account, 30 paid",
        source: "https://docs.onetimesecret.com/en/pricing/compare-plans",
        short: { fr: "7 à 30\u00a0jours selon l'offre", en: "7 to 30\u00a0days depending on the plan" },
      },
      request: {
        fr: "Oui, avec un compte et votre propre domaine",
        en: "Yes, with an account and your own domain",
        source: "https://docs.onetimesecret.com/en/custom-domains/homepage-and-incoming",
      },
      record: {
        fr: "Depuis 2011\u00a0; audit indépendant non trouvé",
        en: "Since 2011; no independent audit found",
        source: "https://onetimesecret.com/en/about",
        short: { fr: "2011", en: "2011" },
      },
    },
  },
  {
    name: "Password Pusher",
    url: "https://eu.pwpush.com/",
    kind: { fr: "Service en ligne, gratuit ou payant", en: "Online service, free or paid" },
    home: true,
    answers: {
      key: {
        fr: "Le service\u00a0: il chiffre sur son serveur",
        en: "The service: it encrypts on its server",
        source: "https://docs.pwpush.com/docs/security/",
      },
      free: {
        fr: "Un texte, un lien ou un QR code\u00a0; pas de fichier",
        en: "Text, a link or a QR code; no files",
        source: "https://eu.pwpush.com/p/new",
      },
      reads: {
        fr: "De 1 à 100\u00a0fois, au choix\u00a0; 5 par défaut",
        en: "1 to 100\u00a0times, your choice; 5 by default",
        source: "https://eu.pwpush.com/p/new",
      },
      drop: {
        fr: "À rouvrir s'il reste des lectures\u00a0; sinon, perdu",
        en: "Can be reopened if views remain; otherwise it is lost",
        source: `${PASSWORD_PUSHER_CODE}/app/models/push.rb#L252-L312`,
        short: { fr: "À rouvrir s'il reste des lectures (5\u00a0par\u00a0défaut)", en: "Can be reopened if views remain (5 by default)" },
      },
      preview: {
        fr: "Non, si l'étape de clic reste cochée",
        en: "No, if the click step stays on",
        source: "https://docs.pwpush.com/docs/faq/pushes/",
      },
      check: {
        fr: "Pas de méthode trouvée",
        en: "No method found",
        source: "https://docs.pwpush.com/docs/faq/trust-security/",
      },
      lifetime: {
        fr: "3\u00a0mois",
        en: "3\u00a0months",
        source: "https://eu.pwpush.com/help/api/pushes",
      },
      request: {
        fr: "Oui, avec un compte gratuit",
        en: "Yes, with a free account",
        source: "https://docs.pwpush.com/docs/hosted-free/",
      },
      record: {
        fr: "Depuis 2011\u00a0; audits cités par l'éditeur, rapport non trouvé",
        en: "Since 2011; audits mentioned by the publisher, no report found",
        source: "https://docs.pwpush.com/docs/faq/trust-security/",
        short: { fr: "2011", en: "2011" },
      },
    },
  },
  {
    name: "Password.link",
    url: "https://password.link/",
    kind: { fr: "Service en ligne, gratuit ou payant", en: "Online service, free or paid" },
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le service",
        en: "Whoever has the link, not the service",
        source: "https://password.link/en/p/faq",
      },
      free: {
        fr: "Un texte\u00a0; pas de fichier",
        en: "Text only, no files",
        source: "https://password.link/en",
      },
      reads: {
        fr: "Une fois\u00a0; jusqu'à 100 avec un compte",
        en: "Once; up to 100 with an account",
        source: "https://password.link/en/p/docs/api#create-secret",
      },
      drop: {
        fr: "Perdu, si le lien est à lecture unique",
        en: "Lost, if the link is one-time",
        source: "https://password.link/en/p/docs/api#view-secret",
      },
      preview: {
        fr: "Non, si l'étape de clic est gardée",
        en: "No, if the click step is kept",
        source: "https://password.link/en/p/docs/api#create-secret",
      },
      check: {
        fr: "Code public non trouvé",
        en: "No public code found",
        source: "https://password.link/en/p/self-hosted-secure-one-time-link-service",
      },
      lifetime: {
        fr: "Jusqu'à 500\u00a0heures (près de 21\u00a0jours) avec un compte\u00a0; sinon, non trouvé",
        en: "Up to 500\u00a0hours (almost 21\u00a0days) with an account; otherwise not found",
        source: "https://password.link/en/p/docs/api#create-secret",
      },
      request: {
        fr: "Oui, avec un compte gratuit",
        en: "Yes, with a free account",
        source: "https://password.link/en/p/plans",
      },
      record: {
        fr: "Depuis 2016\u00a0; audit indépendant non trouvé",
        en: "Since 2016; no independent audit found",
        source: "https://password.link/en/p/about",
      },
    },
  },
  {
    name: "scrt.link",
    url: "https://scrt.link/",
    kind: { fr: "Service en ligne, gratuit ou payant", en: "Online service, free or paid" },
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le service",
        en: "Whoever has the link, not the service",
        source: "https://scrt.link/docs/encryption",
      },
      free: {
        fr: "150\u00a0caractères, ou 1\u00a0Mo de fichiers",
        en: "150\u00a0characters, or 1\u00a0MB of files",
        source: "https://scrt.link/alternatives/onetimesecret",
      },
      reads: {
        fr: "Une fois\u00a0; jusqu'à 1\u00a0000 en payant",
        en: "Once; up to 1,000 on paid plans",
        source: `${SCRT_LINK_CODE}/src/lib/data/plans.ts#L24-L131`,
      },
      drop: {
        fr: "Texte perdu\u00a0; un fichier commencé peut se relancer",
        en: "Text lost; a file already started can be restarted",
        source: `${SCRT_LINK_CODE}/src/routes/%28app%29/%28default%29/s/%2Bpage.server.ts#L180-L196`,
      },
      preview: {
        fr: "Non\u00a0: il faut cliquer",
        en: "No: someone has to click",
        source: "https://scrt.link/blog/how-secret-links-work",
      },
      check: {
        fr: "Pas de méthode trouvée",
        en: "No method found",
        source: "https://scrt.link/blog/how-secret-links-work",
      },
      lifetime: {
        fr: "24\u00a0heures\u00a0; 7 ou 30\u00a0jours en payant",
        en: "24\u00a0hours; 7 or 30\u00a0days on paid plans",
        source: "https://scrt.link/pricing",
      },
      request: {
        fr: "Oui, en payant",
        en: "Yes, on a paid plan",
        source: "https://scrt.link/pricing",
      },
      record: {
        fr: "Depuis 2021\u00a0; rapport d'audit non trouvé",
        en: "Since 2021; no audit report found",
        source: "https://scrt.link/blog/scrt-link-version-2",
      },
    },
  },
  {
    name: "1Password",
    url: "https://support.1password.com/share-items/",
    kind: { fr: "Fonction d'un gestionnaire de mots de passe payant", en: "Feature of a paid password manager" },
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le service",
        en: "Whoever has the link, not the service",
        source: "https://support.1password.com/share-items-security/",
      },
      free: {
        fr: "Abonnement obligatoire",
        en: "Subscription required",
        source: "https://support.1password.com/share-items/",
      },
      reads: {
        fr: "Sans limite, ou une seule, au choix",
        en: "Unlimited, or just once, your choice",
        source: "https://www.1password.dev/sdks/share-items",
      },
      drop: {
        fr: "À rouvrir avant l'échéance\u00a0; lecture unique\u00a0: non trouvé",
        en: "Can be reopened before it expires; single view: not found",
        source: "https://support.1password.com/share-items/",
      },
      preview: {
        fr: "Pas un simple aperçu",
        en: "Not by a simple preview",
        source: "https://agilebits.github.io/security-design/share.html",
      },
      check: {
        fr: "Pas pour la page web\u00a0; applications vérifiables",
        en: "Not for the web page; the apps can be checked",
        source: "https://support.1password.com/verify-download/",
      },
      lifetime: {
        fr: "30\u00a0jours",
        en: "30\u00a0days",
        source: "https://support.1password.com/manage-item-sharing/",
      },
      request: {
        fr: "Non trouvé",
        en: "Not found",
        source: "https://support.1password.com/share-items/",
      },
      record: {
        fr: "Depuis octobre 2021\u00a0; audits indépendants publiés",
        en: "Since October 2021; independent audits published",
        source: "https://support.1password.com/security-assessments/",
      },
    },
  },
  {
    name: "Bitwarden Send",
    url: "https://bitwarden.com/products/send/",
    kind: { fr: "Fonction d'un gestionnaire de mots de passe", en: "Feature of a password manager" },
    home: true,
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le service",
        en: "Whoever has the link, not the service",
        source: "https://bitwarden.com/help/send-encryption/",
      },
      free: {
        fr: "Compte obligatoire, gratuit pour un texte",
        en: "Account required, free for text",
        source: "https://bitwarden.com/help/create-send/",
      },
      reads: {
        fr: "Sans limite par défaut\u00a0; limite au choix",
        en: "Unlimited by default; you can set a limit",
        source: "https://bitwarden.com/help/send-lifespan/",
      },
      drop: {
        fr: "À rouvrir, sauf limite atteinte",
        en: "Can be reopened, unless the limit is reached",
        source: "https://bitwarden.com/help/send-lifespan/",
      },
      preview: {
        fr: "Pas un simple aperçu",
        en: "Not by a simple preview",
        source: "https://bitwarden.com/help/send-encryption/",
      },
      check: {
        fr: "Pas pour la page web\u00a0; applications vérifiables",
        en: "Not for the web page; the apps can be checked",
        source: "https://bitwarden.com/help/security-faqs/",
      },
      lifetime: {
        fr: "30\u00a0jours",
        en: "30\u00a0days",
        source: "https://bitwarden.com/help/create-send/",
      },
      request: {
        fr: "Non trouvé",
        en: "Not found",
        source: "https://bitwarden.com/help/about-send/",
      },
      record: {
        fr: "Depuis mars 2021\u00a0; audits indépendants publiés",
        en: "Since March 2021; independent audits published",
        source: "https://bitwarden.com/help/is-bitwarden-audited/",
        short: { fr: "2021, audits indépendants publiés", en: "2021, independent audits published" },
      },
    },
  },
  {
    name: "PrivateBin",
    url: "https://privatebin.info/",
    kind: { fr: "Logiciel installé par de nombreux sites", en: "Software run by many websites" },
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le serveur",
        en: "Whoever has the link, not the server",
        source: `${PRIVATEBIN_CODE}/README.md?plain=1#L46-L51`,
      },
      free: {
        fr: "Selon le site\u00a0; par défaut, 10\u00a0Mo, sans fichier",
        en: "Depends on the site; by default, 10\u00a0MB, no files",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L34-L48`,
      },
      reads: {
        fr: "Sans limite par défaut\u00a0; une seule en option",
        en: "Unlimited by default; once as an option",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L37-L38`,
      },
      drop: {
        fr: "À rouvrir, sauf si la lecture unique est cochée",
        en: "Can be reopened, unless read-once was ticked",
        source: `${PRIVATEBIN_CODE}/lib/Model/Paste.php#L75-L80`,
      },
      preview: {
        fr: "Non en lecture unique\u00a0: il faut confirmer",
        en: "Not for a read-once link: someone has to confirm",
        source: `${PRIVATEBIN_CODE}/CHANGELOG.md?plain=1#L199-L202`,
      },
      check: {
        fr: "Pas garanti sur le site d'un autre\u00a0; oui si vous l'installez",
        en: "Not guaranteed on someone else's site; yes if you install it",
        source: `${PRIVATEBIN_CODE}/README.md?plain=1#L34-L35`,
      },
      lifetime: {
        fr: "Sans limite, si le site le permet",
        en: "No limit, if the site allows it",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L154-L170`,
      },
      request: {
        fr: "Non trouvé",
        en: "Not found",
        source: `${PRIVATEBIN_CODE}/README.md`,
      },
      record: {
        fr: "Depuis 2012 (ZeroBin)\u00a0; audit indépendant de 4\u00a0heures en 2014",
        en: "Since 2012 (as ZeroBin); a 4-hour independent audit in 2014",
        source: "https://defuse.ca/audits/zerobin.htm",
      },
    },
  },
  {
    name: "Yopass",
    url: "https://yopass.se/",
    kind: { fr: "Logiciel à installer soi-même", en: "Software you install yourself" },
    answers: {
      key: {
        fr: "Ceux qui ont le lien, pas le serveur",
        en: "Whoever has the link, not the server",
        source: `${YOPASS_CODE}/README.md?plain=1#L36-L39`,
      },
      free: {
        fr: "Selon l'installation\u00a0; par défaut, 10\u00a0000\u00a0caractères ou 512\u00a0Ko",
        en: "Depends on the installation; by default, 10,000\u00a0characters or 512\u00a0KB",
        source: `${YOPASS_CODE}/server/src/config.rs#L81-L86`,
      },
      reads: {
        fr: "Une fois par défaut\u00a0; sinon sans limite",
        en: "Once by default; otherwise unlimited",
        source: `${YOPASS_CODE}/server/src/config.rs#L120-L122`,
      },
      drop: {
        fr: "Perdu, si le lien est à lecture unique",
        en: "Lost, if the link is one-time",
        source: `${YOPASS_CODE}/server/src/handlers/secret.rs#L378-L390`,
      },
      preview: {
        fr: "Non\u00a0: il faut cliquer",
        en: "No: someone has to click",
        source: `${YOPASS_CODE}/website/src/features/display-secret/Prefetcher.tsx#L42-L138`,
      },
      check: {
        fr: "Oui, si vous l'installez vous-même",
        en: "Yes, if you install it yourself",
        source: `${YOPASS_CODE}/.github/workflows/release.yml#L116-L134`,
      },
      lifetime: {
        fr: "7\u00a0jours\u00a0; plus si l'installation le permet",
        en: "7\u00a0days; longer if the installation allows it",
        source: `${YOPASS_CODE}/server/src/util.rs#L202-L210`,
      },
      request: {
        fr: "Oui, avec une licence payante",
        en: "Yes, with a paid licence",
        source: "https://yopass.se/docs/secret-requests",
      },
      record: {
        fr: "Depuis 2014\u00a0; audit indépendant non trouvé",
        en: "Since 2014; no independent audit found",
        source: "https://yopass.se/",
      },
    },
  },
];

/** Ce que dit la page d'un service dont elle ne sait rien : le taire ferait croire qu'il n'existe pas. */
export const UNREAD: Wording = { fr: "Nous n'avons pas pu lire ses pages, donc nous n'en disons rien.", en: "We couldn't read its pages, so we say nothing about it." };

/** Des services proches du nôtre, que le tableau ne détaille pas. Sans aucun fait, la page dit `UNREAD`. */
export const ELSEWHERE: readonly { name: string; url: string; facts: readonly Fact[] }[] = [
  // Très connu, mais son site refuse les lectures automatiques : à lire à la main avant de lui donner sa colonne.
  { name: "Privnote", url: "https://privnote.com/", facts: [] },
  {
    name: "Send",
    url: "https://send.vis.ee/",
    facts: [
      {
        fr: "Fichiers de 2,5\u00a0Go au plus, sans compte",
        en: "Files up to 2.5\u00a0GB, without an account",
        source: "https://send.vis.ee/",
      },
      {
        fr: "Un téléchargement ne compte qu'une fois le fichier envoyé en entier",
        en: "A download counts only once the whole file has been sent",
        source: `${SEND_CODE}/server/routes/download.js#L22-L38`,
      },
    ],
  },
  {
    name: "Cryptgeon",
    url: "https://cryptgeon.org/",
    facts: [
      {
        fr: "Un texte, ou 37\u00a0Mo environ de fichiers, sans compte",
        en: "Text, or about 37\u00a0MB of files, without an account",
        source: "https://cryptgeon.org/",
      },
      {
        fr: "Une seule lecture par défaut",
        en: "A single view by default",
        source: `${CRYPTGEON_CODE}/packages/frontend/src/lib/views/Create.svelte#L19-L24`,
      },
    ],
  },
  {
    name: "PrivSend",
    url: "https://privsend.app/",
    facts: [
      {
        fr: "Un texte, ou 25\u00a0Mo de fichiers, sans compte",
        en: "Text, or 25\u00a0MB of files, without an account",
        source: "https://privsend.app/how",
      },
      {
        fr: "La page laissée ouverte peut reprendre un fichier coupé, pendant 60\u00a0minutes au plus",
        en: "The page left open can retry a dropped file, for up to 60\u00a0minutes",
        source: `${PRIVSEND_CODE}/static/reveal.js#L164-L193`,
      },
      {
        fr: "On peut aussi y demander un secret",
        en: "You can also ask for a secret there",
        source: "https://privsend.app/drops",
      },
      {
        fr: "Une méthode publiée permet de vérifier son code",
        en: "A published method lets you check its code",
        source: "https://privsend.app/verify",
      },
    ],
  },
];
