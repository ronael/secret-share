/**
 * La comparaison avec les autres services, telle que la montrent l'accueil et la page de comparaison.
 * Ce sont des faits sur des tiers, lus un jour donné : ils vivent à part des textes de ces pages,
 * chacun avec l'adresse où il a été lu.
 *
 * Corriger une réponse : rouvrir sa source, changer la réponse dans les deux langues, et l'adresse si
 * la page a bougé. Après avoir tout relu, changer aussi `CHECKED_ON`. Les règles : les mêmes questions
 * pour tous, y compris celles où nous perdons ; « non trouvé » quand on a cherché sans trouver, jamais
 * « non » ; ni adjectif, ni prix, ni logo ; « parmi ces services », jamais « le seul ». Une réponse
 * s'écrit comme on la dirait, en une phrase courte.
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
  record: { fr: "Depuis quand existe-t-il, et qui l'a audité\u00a0?", en: "How long has it been around, and who audited it?", home: true, short: { fr: "Depuis quand existe-t-il\u00a0?", en: "How long has it been around?" } },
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
    kind: { fr: "Un service en ligne gratuit", en: "A free online service" },
    home: true,
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: `${OUR_CODE}/docs/security.md?plain=1#L5-L7`,
      },
      free: {
        fr: "Un texte, ou jusqu'à 100\u00a0Mo de fichiers",
        en: "Text, or up to 100\u00a0MB of files",
        source: `${OUR_DOCS}/security.md#open-to-everyone`,
      },
      reads: {
        fr: "Toujours une seule fois",
        en: "Always just once",
        source: `${OUR_CODE}/src/worker/secret-box.ts#L346-L382`,
      },
      drop: {
        fr: "La même page peut redemander le secret pendant 15\u00a0minutes",
        en: "The same page can ask for the secret again for 15\u00a0minutes",
        source: `${OUR_CODE}/docs/security.md?plain=1#L9`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: `${OUR_CODE}/src/worker/index.ts#L201-L223`,
      },
      check: {
        fr: "Oui, avec une méthode publiée et des fichiers signés",
        en: "Yes, with a published method and signed files",
        source: `${OUR_CODE}/docs/security.md?plain=1#L68-L91`,
      },
      lifetime: {
        fr: "7\u00a0jours",
        en: "7\u00a0days",
        source: `${OUR_CODE}/src/project/config/index.ts#L115-L118`,
      },
      request: {
        fr: "Oui, un texte ou des fichiers, gratuitement et sans compte",
        en: "Yes, text or files, free and without an account",
        source: `${OUR_DOCS}/security.md#asking-for-a-secret`,
      },
      record: {
        fr: "En ligne depuis le 23\u00a0décembre 2026, sans audit indépendant",
        en: "Online since 23\u00a0December 2026, with no independent audit",
        source: "https://github.com/ronael/secret-share/tree/deploy-20261223-1857",
        short: { fr: "Depuis décembre 2026, sans audit indépendant", en: "Since December 2026, with no independent audit" },
      },
    },
  },
  {
    name: "1time.io",
    url: "https://1time.io/",
    kind: { fr: "Un service en ligne gratuit", en: "A free online service" },
    home: true,
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: "https://1time.io/",
      },
      free: {
        fr: "Un texte, ou jusqu'à 250\u00a0Mo de fichiers",
        en: "Text, or up to 250\u00a0MB of files",
        source: "https://1time.io/secure-file-sharing/",
      },
      reads: {
        fr: "Une seule fois, ou jusqu'à 10 si vous le choisissez",
        en: "Once, or up to 10\u00a0times if you choose to",
        source: "https://1time.io/",
      },
      drop: {
        fr: "Le secret est perdu, sauf si vous aviez permis plusieurs lectures",
        en: "The secret is lost, unless you allowed more than one view",
        source: `${ONE_TIME_IO_CODE}/backend/storage.go#L740-L749`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: "https://1time.io/",
      },
      check: {
        fr: "Nous n'avons pas trouvé de méthode, mais la version mise en ligne se télécharge",
        en: "We didn't find a method, but the version put online can be downloaded",
        source: "https://github.com/shingrus/1time.io/releases/tag/deploy",
      },
      lifetime: {
        fr: "30\u00a0jours",
        en: "30\u00a0days",
        source: "https://1time.io/",
      },
      request: {
        fr: "Oui, un texte, gratuitement et sans compte",
        en: "Yes, text only, free and without an account",
        source: "https://1time.io/request-password-securely/",
      },
      record: {
        fr: "Son code est public depuis 2018, sans audit indépendant à notre connaissance",
        en: "Its code has been public since 2018, with no independent audit that we know of",
        source: `${ONE_TIME_IO_CODE}/LICENSE#L3`,
        short: { fr: "Son code est public depuis 2018", en: "Its code has been public since 2018" },
      },
    },
  },
  {
    name: "Onetime Secret",
    url: "https://onetimesecret.com/",
    kind: { fr: "Un service en ligne, gratuit ou payant", en: "An online service, free or paid" },
    home: true,
    answers: {
      key: {
        fr: "Le service, qui chiffre sur son serveur",
        en: "The service, which encrypts on its server",
        source: `${ONETIME_SECRET_CODE}/docs/architecture/encryption-at-rest-dpa-audit.md?plain=1#L34`,
      },
      free: {
        fr: "Un texte, mais pas de fichier",
        en: "Text, but no files",
        source: "https://onetimesecret.com/en/about",
      },
      reads: {
        fr: "Une seule fois",
        en: "Just once",
        source: "https://docs.onetimesecret.com/en/share/what-recipients-see",
      },
      drop: {
        fr: "Le secret est perdu, il faut un nouveau lien",
        en: "The secret is lost, and a new link is needed",
        source: `${ONETIME_SECRET_CODE}/docs/adr/adr-019-at-most-once-secret-reveal.md?plain=1#L73-L76`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: "https://docs.onetimesecret.com/en/share/what-recipients-see",
      },
      check: {
        fr: "Nous n'avons pas trouvé de méthode",
        en: "We didn't find a method",
        source: "https://github.com/onetimesecret/onetimesecret/tree/1e3b38ae5947eed97c1e450dccf8fc5c7eeb4828",
      },
      lifetime: {
        fr: "7\u00a0jours, 14 avec un compte gratuit ou 30 en payant",
        en: "7\u00a0days, 14 with a free account or 30 on a paid plan",
        source: "https://docs.onetimesecret.com/en/pricing/compare-plans",
        short: { fr: "De 7 à 30\u00a0jours selon l'offre", en: "From 7 to 30\u00a0days depending on the plan" },
      },
      request: {
        fr: "Oui, avec un compte et votre propre domaine",
        en: "Yes, with an account and your own domain",
        source: "https://docs.onetimesecret.com/en/custom-domains/homepage-and-incoming",
      },
      record: {
        fr: "Depuis 2011, sans audit indépendant à notre connaissance",
        en: "Since 2011, with no independent audit that we know of",
        source: "https://onetimesecret.com/en/about",
        short: { fr: "Depuis 2011", en: "Since 2011" },
      },
    },
  },
  {
    name: "Password Pusher",
    url: "https://eu.pwpush.com/",
    kind: { fr: "Un service en ligne, gratuit ou payant", en: "An online service, free or paid" },
    home: true,
    answers: {
      key: {
        fr: "Le service, qui chiffre sur son serveur",
        en: "The service, which encrypts on its server",
        source: "https://docs.pwpush.com/docs/security/",
      },
      free: {
        fr: "Un texte, un lien ou un QR code, mais pas de fichier",
        en: "Text, a link or a QR code, but no files",
        source: "https://eu.pwpush.com/p/new",
      },
      reads: {
        fr: "De 1 à 100\u00a0fois, et 5 si vous ne changez rien",
        en: "From 1 to 100\u00a0times, and 5 if you change nothing",
        source: "https://eu.pwpush.com/p/new",
      },
      drop: {
        fr: "Le lien se rouvre s'il reste des lectures, sinon le secret est perdu",
        en: "The link can be reopened if views remain, otherwise the secret is lost",
        source: `${PASSWORD_PUSHER_CODE}/app/models/push.rb#L252-L312`,
        short: { fr: "Le lien se rouvre s'il reste des lectures (5\u00a0par\u00a0défaut)", en: "The link can be reopened if views remain (5 by default)" },
      },
      preview: {
        fr: "Non, tant que l'étape de clic reste cochée",
        en: "No, as long as the click step stays on",
        source: "https://docs.pwpush.com/docs/faq/pushes/",
      },
      check: {
        fr: "Nous n'avons pas trouvé de méthode",
        en: "We didn't find a method",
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
        fr: "Depuis 2011, et l'éditeur cite des audits dont nous n'avons pas trouvé le rapport",
        en: "Since 2011, and the publisher mentions audits whose report we didn't find",
        source: "https://docs.pwpush.com/docs/faq/trust-security/",
        short: { fr: "Depuis 2011", en: "Since 2011" },
      },
    },
  },
  {
    name: "Password.link",
    url: "https://password.link/",
    kind: { fr: "Un service en ligne, gratuit ou payant", en: "An online service, free or paid" },
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: "https://password.link/en/p/faq",
      },
      free: {
        fr: "Un texte, mais pas de fichier",
        en: "Text, but no files",
        source: "https://password.link/en",
      },
      reads: {
        fr: "Une seule fois, ou jusqu'à 100 avec un compte",
        en: "Once, or up to 100\u00a0times with an account",
        source: "https://password.link/en/p/docs/api#create-secret",
      },
      drop: {
        fr: "Le secret est perdu si le lien ne s'ouvre qu'une fois",
        en: "The secret is lost if the link opens only once",
        source: "https://password.link/en/p/docs/api#view-secret",
      },
      preview: {
        fr: "Non, tant que l'étape de clic est gardée",
        en: "No, as long as the click step is kept",
        source: "https://password.link/en/p/docs/api#create-secret",
      },
      check: {
        fr: "Nous n'avons pas trouvé de code public",
        en: "We didn't find any public code",
        source: "https://password.link/en/p/self-hosted-secure-one-time-link-service",
      },
      lifetime: {
        fr: "500\u00a0heures avec un compte, soit près de 21\u00a0jours, mais sans compte nous ne savons pas",
        en: "500\u00a0hours with an account, almost 21\u00a0days, but we don't know without one",
        source: "https://password.link/en/p/docs/api#create-secret",
      },
      request: {
        fr: "Oui, avec un compte gratuit",
        en: "Yes, with a free account",
        source: "https://password.link/en/p/plans",
      },
      record: {
        fr: "Depuis 2016, sans audit indépendant à notre connaissance",
        en: "Since 2016, with no independent audit that we know of",
        source: "https://password.link/en/p/about",
      },
    },
  },
  {
    name: "scrt.link",
    url: "https://scrt.link/",
    kind: { fr: "Un service en ligne, gratuit ou payant", en: "An online service, free or paid" },
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: "https://scrt.link/docs/encryption",
      },
      free: {
        fr: "150\u00a0caractères, ou jusqu'à 1\u00a0Mo de fichiers",
        en: "150\u00a0characters, or up to 1\u00a0MB of files",
        source: "https://scrt.link/alternatives/onetimesecret",
      },
      reads: {
        fr: "Une seule fois, ou jusqu'à 1\u00a0000 avec une offre payante",
        en: "Once, or up to 1,000\u00a0times on a paid plan",
        source: `${SCRT_LINK_CODE}/src/lib/data/plans.ts#L24-L131`,
      },
      drop: {
        fr: "Un texte est perdu, mais un fichier commencé peut se relancer",
        en: "Text is lost, but a file already started can be restarted",
        source: `${SCRT_LINK_CODE}/src/routes/%28app%29/%28default%29/s/%2Bpage.server.ts#L180-L196`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: "https://scrt.link/blog/how-secret-links-work",
      },
      check: {
        fr: "Nous n'avons pas trouvé de méthode",
        en: "We didn't find a method",
        source: "https://scrt.link/blog/how-secret-links-work",
      },
      lifetime: {
        fr: "24\u00a0heures, et 7 ou 30\u00a0jours avec une offre payante",
        en: "24\u00a0hours, and 7 or 30\u00a0days on a paid plan",
        source: "https://scrt.link/pricing",
      },
      request: {
        fr: "Oui, avec une offre payante",
        en: "Yes, on a paid plan",
        source: "https://scrt.link/pricing",
      },
      record: {
        fr: "Depuis 2021, sans rapport d'audit à notre connaissance",
        en: "Since 2021, with no audit report that we know of",
        source: "https://scrt.link/blog/scrt-link-version-2",
      },
    },
  },
  {
    name: "1Password",
    url: "https://support.1password.com/share-items/",
    kind: { fr: "Une fonction d'un gestionnaire de mots de passe payant", en: "A feature of a paid password manager" },
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: "https://support.1password.com/share-items-security/",
      },
      free: {
        fr: "Rien sans abonnement",
        en: "Nothing without a subscription",
        source: "https://support.1password.com/share-items/",
      },
      reads: {
        fr: "Sans limite, ou une seule fois si vous le choisissez",
        en: "No limit, or just once if you choose to",
        source: "https://www.1password.dev/sdks/share-items",
      },
      drop: {
        fr: "Le lien se rouvre jusqu'à son échéance, mais nous ne savons pas pour une lecture unique",
        en: "The link can be reopened until it expires, but we don't know about a single view",
        source: "https://support.1password.com/share-items/",
      },
      preview: {
        fr: "Non, un simple aperçu ne suffit pas",
        en: "No, a simple preview is not enough",
        source: "https://agilebits.github.io/security-design/share.html",
      },
      check: {
        fr: "Pas pour la page web, mais les applications se vérifient",
        en: "Not for the web page, but the apps can be checked",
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
        fr: "Depuis octobre 2021, avec des audits indépendants publiés",
        en: "Since October 2021, with published independent audits",
        source: "https://support.1password.com/security-assessments/",
      },
    },
  },
  {
    name: "Bitwarden Send",
    url: "https://bitwarden.com/products/send/",
    kind: { fr: "Une fonction d'un gestionnaire de mots de passe", en: "A feature of a password manager" },
    home: true,
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: "https://bitwarden.com/help/send-encryption/",
      },
      free: {
        fr: "Rien sans compte, mais un compte gratuit suffit pour un texte",
        en: "Nothing without an account, but a free one is enough for text",
        source: "https://bitwarden.com/help/create-send/",
      },
      reads: {
        fr: "Sans limite, sauf si vous en fixez une",
        en: "No limit, unless you set one",
        source: "https://bitwarden.com/help/send-lifespan/",
      },
      drop: {
        fr: "Le lien se rouvre, sauf si la limite est atteinte",
        en: "The link can be reopened, unless the limit is reached",
        source: "https://bitwarden.com/help/send-lifespan/",
      },
      preview: {
        fr: "Non, un simple aperçu ne suffit pas",
        en: "No, a simple preview is not enough",
        source: "https://bitwarden.com/help/send-encryption/",
      },
      check: {
        fr: "Pas pour la page web, mais les applications se vérifient",
        en: "Not for the web page, but the apps can be checked",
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
        fr: "Depuis mars 2021, avec des audits indépendants publiés",
        en: "Since March 2021, with published independent audits",
        source: "https://bitwarden.com/help/is-bitwarden-audited/",
        short: { fr: "Depuis 2021, avec des audits indépendants publiés", en: "Since 2021, with published independent audits" },
      },
    },
  },
  {
    name: "PrivateBin",
    url: "https://privatebin.info/",
    kind: { fr: "Un logiciel que beaucoup de sites installent", en: "Software that many websites run" },
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: `${PRIVATEBIN_CODE}/README.md?plain=1#L46-L51`,
      },
      free: {
        fr: "Jusqu'à 10\u00a0Mo de texte et aucun fichier, sauf si le site en décide autrement",
        en: "Up to 10\u00a0MB of text and no files, unless the site decides otherwise",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L34-L48`,
      },
      reads: {
        fr: "Sans limite, ou une seule fois si vous cochez l'option",
        en: "No limit, or just once if you tick the option",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L37-L38`,
      },
      drop: {
        fr: "Le lien se rouvre, sauf si la lecture unique était cochée",
        en: "The link can be reopened, unless read-once was ticked",
        source: `${PRIVATEBIN_CODE}/lib/Model/Paste.php#L75-L80`,
      },
      preview: {
        fr: "Non, un lien à lecture unique demande de confirmer",
        en: "No, a read-once link asks for confirmation",
        source: `${PRIVATEBIN_CODE}/CHANGELOG.md?plain=1#L199-L202`,
      },
      check: {
        fr: "Oui si vous l'installez, mais rien ne le garantit sur le site d'un autre",
        en: "Yes if you install it, but nothing guarantees it on someone else's site",
        source: `${PRIVATEBIN_CODE}/README.md?plain=1#L34-L35`,
      },
      lifetime: {
        fr: "Sans limite si le site le permet",
        en: "No limit if the site allows it",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L154-L170`,
      },
      request: {
        fr: "Non trouvé",
        en: "Not found",
        source: `${PRIVATEBIN_CODE}/README.md`,
      },
      record: {
        fr: "Depuis 2012, d'abord sous le nom de ZeroBin, avec un audit indépendant de 4\u00a0heures en 2014",
        en: "Since 2012, first as ZeroBin, with an independent audit of 4\u00a0hours in 2014",
        source: "https://defuse.ca/audits/zerobin.htm",
      },
    },
  },
  {
    name: "Yopass",
    url: "https://yopass.se/",
    kind: { fr: "Un logiciel à installer soi-même", en: "Software you install yourself" },
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only whoever has the link",
        source: `${YOPASS_CODE}/README.md?plain=1#L36-L39`,
      },
      free: {
        fr: "10\u00a0000\u00a0caractères, ou un fichier de 512\u00a0Ko, sauf si l'installation est réglée autrement",
        en: "10,000\u00a0characters, or a 512\u00a0KB file, unless the installation is set differently",
        source: `${YOPASS_CODE}/server/src/config.rs#L81-L86`,
      },
      reads: {
        fr: "Une seule fois, ou sans limite si vous décochez l'option",
        en: "Just once, or with no limit if you untick the option",
        source: `${YOPASS_CODE}/server/src/config.rs#L120-L122`,
      },
      drop: {
        fr: "Le secret est perdu si le lien ne s'ouvre qu'une fois",
        en: "The secret is lost if the link opens only once",
        source: `${YOPASS_CODE}/server/src/handlers/secret.rs#L378-L390`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: `${YOPASS_CODE}/website/src/features/display-secret/Prefetcher.tsx#L42-L138`,
      },
      check: {
        fr: "Oui, si vous l'installez vous-même",
        en: "Yes, if you install it yourself",
        source: `${YOPASS_CODE}/.github/workflows/release.yml#L116-L134`,
      },
      lifetime: {
        fr: "7\u00a0jours, ou plus si l'installation le permet",
        en: "7\u00a0days, or longer if the installation allows it",
        source: `${YOPASS_CODE}/server/src/util.rs#L202-L210`,
      },
      request: {
        fr: "Oui, avec une licence payante",
        en: "Yes, with a paid licence",
        source: "https://yopass.se/docs/secret-requests",
      },
      record: {
        fr: "Depuis 2014, sans audit indépendant à notre connaissance",
        en: "Since 2014, with no independent audit that we know of",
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
        fr: "On y envoie jusqu'à 2,5\u00a0Go de fichiers sans compte",
        en: "You can send up to 2.5\u00a0GB of files without an account",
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
        fr: "On y envoie un texte, ou environ 37\u00a0Mo de fichiers, sans compte",
        en: "You can send text, or about 37\u00a0MB of files, without an account",
        source: "https://cryptgeon.org/",
      },
      {
        fr: "Le lien ne s'ouvre qu'une fois, sauf si vous changez ce réglage",
        en: "The link opens once, unless you change that setting",
        source: `${CRYPTGEON_CODE}/packages/frontend/src/lib/views/Create.svelte#L19-L24`,
      },
    ],
  },
  {
    name: "PrivSend",
    url: "https://privsend.app/",
    facts: [
      {
        fr: "On y envoie un texte, ou 25\u00a0Mo de fichiers, sans compte",
        en: "You can send text, or 25\u00a0MB of files, without an account",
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
