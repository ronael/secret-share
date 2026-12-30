/**
 * La comparaison avec les autres services, telle que la montrent l'accueil et la page de comparaison.
 * Ce sont des faits sur des tiers, lus un jour donné : ils vivent à part des textes de ces pages,
 * chacun avec l'adresse où il a été lu.
 *
 * Corriger une réponse : rouvrir sa source, changer la réponse dans les deux langues, et l'adresse si
 * la page a bougé. Après avoir tout relu, changer aussi `CHECKED_ON`. Les règles : les mêmes questions
 * pour tous, y compris celles où nous perdons ; « nous n'avons pas trouvé… » quand on a cherché sans
 * trouver, jamais « non » ; ni adjectif, ni prix, ni logo ; « parmi ces services », jamais « le seul ».
 * Une réponse s'écrit comme on la dirait, en une phrase courte qui se comprend sans note en bas de page.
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
export const CHECKED_ON = { day: "2026-12-23", fr: "23\u00a0décembre 2026", en: "December\u00a023, 2026" };

/** Ce qu'on demande à chaque service. */
export type QuestionId = "key" | "free" | "reads" | "drop" | "preview" | "check" | "lifetime" | "request" | "record";

/** Les mêmes questions pour tous, dans l'ordre où on se les pose. */
export const QUESTIONS: Readonly<Record<QuestionId, Question>> = {
  key: { fr: "Qui peut lire ce que j'envoie\u00a0?", en: "Who can read what you send?", home: true },
  free: { fr: "Sans compte et sans payer, que peut-on envoyer\u00a0?", en: "What can you send for free, without an account?", home: true },
  reads: { fr: "Combien de fois peut-on ouvrir le lien\u00a0?", en: "How many times can the link be opened?" },
  drop: { fr: "Et si la connexion coupe pendant l'ouverture\u00a0?", en: "What if the connection drops while the link is opening?", home: true },
  preview: { fr: "Slack ou WhatsApp peuvent-ils ouvrir le secret en préparant l'aperçu du lien\u00a0?", en: "Can Slack or WhatsApp use up the link just by showing a preview of it?" },
  check: { fr: "Peut-on vérifier que le site correspond bien au code source qu'il publie\u00a0?", en: "Can you check that the site matches the source code it publishes?" },
  lifetime: { fr: "Combien de temps le lien peut-il rester valable\u00a0?", en: "How long can the link last?", home: true },
  request: { fr: "Peut-on s'en servir pour demander un mot de passe à quelqu'un\u00a0?", en: "Can you use it to ask someone for a password?" },
  record: {
    fr: "Depuis quand ce service existe-t-il, et a-t-il passé un audit de sécurité\u00a0?",
    en: "How long has it been around, and has its security been audited?",
    home: true,
    short: { fr: "Depuis quand ce service existe-t-il\u00a0?", en: "How long has it been around?" },
  },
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
        en: "Only people with the link",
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
        fr: "On peut réessayer pendant au moins 15\u00a0minutes, tant que la page reste ouverte",
        en: "You can try again for at least 15\u00a0minutes, as long as you keep the page open",
        source: `${OUR_CODE}/docs/security.md?plain=1#L9`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: `${OUR_CODE}/src/worker/index.ts#L201-L223`,
      },
      check: {
        fr: "Oui, pour ce que reçoit votre navigateur",
        en: "Yes, for what your browser receives",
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
        en: "Online since December\u00a023, 2026, with no independent audit",
        source: "https://github.com/ronael/secret-share/tree/deploy-20261223-1857",
        short: { fr: "Depuis décembre 2026, sans audit de sécurité indépendant", en: "Since December 2026, with no independent security audit" },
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
        en: "Only people with the link",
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
        fr: "Le secret est perdu, sauf si vous aviez permis plusieurs ouvertures",
        en: "The secret is lost, unless you allowed more than one view",
        source: `${ONE_TIME_IO_CODE}/backend/storage.go#L740-L749`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: "https://1time.io/",
      },
      check: {
        fr: "Nous n'avons pas trouvé comment faire, mais on peut télécharger sur GitHub la version qui est en ligne",
        en: "We didn't find a way to check, but you can download the version that's online from GitHub",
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
        fr: "Au moins depuis 2018, sans audit indépendant à notre connaissance",
        en: "Since at least 2018, with no independent audit that we know of",
        source: `${ONE_TIME_IO_CODE}/LICENSE#L3`,
        short: { fr: "Au moins depuis 2018", en: "Since at least 2018" },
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
        fr: "Le service aussi, car il reçoit le texte avant de le chiffrer",
        en: "The service too, because it receives the text before encrypting it",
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
        en: "The secret is lost, so you need a new link",
        source: `${ONETIME_SECRET_CODE}/docs/adr/adr-019-at-most-once-secret-reveal.md?plain=1#L73-L76`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: "https://docs.onetimesecret.com/en/share/what-recipients-see",
      },
      check: {
        fr: "Nous n'avons pas trouvé comment faire",
        en: "We didn't find a way to check",
        source: "https://github.com/onetimesecret/onetimesecret/tree/1e3b38ae5947eed97c1e450dccf8fc5c7eeb4828",
      },
      lifetime: {
        fr: "7\u00a0jours, 14 avec un compte gratuit ou 30 en payant",
        en: "7\u00a0days, 14 with a free account or 30 on a paid plan",
        source: "https://docs.onetimesecret.com/en/pricing/compare-plans",
        short: { fr: "De 7 à 30\u00a0jours selon l'offre", en: "From 7 to 30\u00a0days depending on the plan" },
      },
      request: {
        fr: "Oui, avec un compte et votre propre nom de domaine",
        en: "Yes, with an account and your own domain name",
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
        fr: "Le service aussi, car il reçoit le texte avant de le chiffrer",
        en: "The service too, because it receives the text before encrypting it",
        source: "https://docs.pwpush.com/docs/security/",
      },
      free: {
        fr: "Un texte, un lien ou un QR code, mais pas de fichier",
        en: "Text, a link or a QR code, but no files",
        source: "https://eu.pwpush.com/p/new",
      },
      reads: {
        fr: "De 1 à 100\u00a0fois (5 si vous ne changez rien)",
        en: "From 1 to 100\u00a0times (5 unless you change it)",
        source: "https://eu.pwpush.com/p/new",
      },
      drop: {
        fr: "On peut rouvrir le lien, sauf si toutes les ouvertures prévues ont servi",
        en: "You can reopen the link, unless it has used up all its views",
        source: `${PASSWORD_PUSHER_CODE}/app/models/push.rb#L252-L312`,
        short: { fr: "On peut rouvrir le lien (5\u00a0ouvertures par défaut)", en: "You can reopen the link (5\u00a0views by default)" },
      },
      preview: {
        fr: "Non, la page demande un clic, sauf si vous avez retiré cette étape",
        en: "No, the page asks for a click, unless you turned that step off",
        source: "https://docs.pwpush.com/docs/faq/pushes/",
      },
      check: {
        fr: "Nous n'avons pas trouvé comment faire",
        en: "We didn't find a way to check",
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
        fr: "Depuis 2011, et son éditeur parle d'audits, mais nous n'avons pas trouvé les rapports",
        en: "Since 2011, and its publisher mentions audits, but we didn't find the reports",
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
        en: "Only people with the link",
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
        fr: "Non, la page demande un clic, sauf si vous avez retiré cette étape",
        en: "No, the page asks for a click, unless you turned that step off",
        source: "https://password.link/en/p/docs/api#create-secret",
      },
      check: {
        fr: "Nous n'avons pas trouvé son code",
        en: "We didn't find its code",
        source: "https://password.link/en/p/self-hosted-secure-one-time-link-service",
      },
      lifetime: {
        fr: "Près de 21\u00a0jours avec un compte (500\u00a0heures), mais nous ne connaissons pas la durée sans compte",
        en: "Almost 21\u00a0days with an account (500\u00a0hours), but we don't know the limit without one",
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
        en: "Only people with the link",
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
        fr: "Un texte est perdu, mais on peut relancer le téléchargement d'un fichier",
        en: "Text is lost, but you can restart a file download",
        source: `${SCRT_LINK_CODE}/src/routes/%28app%29/%28default%29/s/%2Bpage.server.ts#L180-L196`,
      },
      preview: {
        fr: "Non, il faut cliquer",
        en: "No, someone has to click",
        source: "https://scrt.link/blog/how-secret-links-work",
      },
      check: {
        fr: "Nous n'avons pas trouvé comment faire",
        en: "We didn't find a way to check",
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
        en: "Only people with the link",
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
        fr: "On peut rouvrir le lien jusqu'à ce qu'il expire, mais nous ne savons pas ce qu'il en est s'il ne s'ouvre qu'une fois",
        en: "You can reopen the link until it expires, but we don't know about links set to open only once",
        source: "https://support.1password.com/share-items/",
      },
      preview: {
        fr: "Non, l'aperçu n'ouvre pas le secret",
        en: "No, the preview doesn't open it",
        source: "https://agilebits.github.io/security-design/share.html",
      },
      check: {
        fr: "Pas pour le site, mais c'est possible pour les applications",
        en: "Not for the website, but you can check the apps",
        source: "https://support.1password.com/verify-download/",
      },
      lifetime: {
        fr: "30\u00a0jours",
        en: "30\u00a0days",
        source: "https://support.1password.com/manage-item-sharing/",
      },
      request: {
        fr: "Nous n'avons pas trouvé cette fonction",
        en: "We didn't find this feature",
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
        en: "Only people with the link",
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
        fr: "On peut rouvrir le lien, sauf si vous aviez fixé une limite et qu'elle est atteinte",
        en: "You can reopen the link, unless you set a limit and it has been reached",
        source: "https://bitwarden.com/help/send-lifespan/",
      },
      preview: {
        fr: "Non, l'aperçu n'ouvre pas le secret",
        en: "No, the preview doesn't open it",
        source: "https://bitwarden.com/help/send-encryption/",
      },
      check: {
        fr: "Pas pour le site, mais c'est possible pour les applications",
        en: "Not for the website, but you can check the apps",
        source: "https://bitwarden.com/help/security-faqs/",
      },
      lifetime: {
        fr: "30\u00a0jours",
        en: "30\u00a0days",
        source: "https://bitwarden.com/help/create-send/",
      },
      request: {
        fr: "Nous n'avons pas trouvé cette fonction",
        en: "We didn't find this feature",
        source: "https://bitwarden.com/help/about-send/",
      },
      record: {
        fr: "Depuis mars 2021, avec des audits indépendants publiés",
        en: "Since March 2021, with published independent audits",
        source: "https://bitwarden.com/help/is-bitwarden-audited/",
        short: { fr: "Depuis 2021, avec des audits de sécurité indépendants", en: "Since 2021, with independent security audits" },
      },
    },
  },
  {
    name: "PrivateBin",
    url: "https://privatebin.info/",
    kind: { fr: "Un logiciel proposé par beaucoup de sites différents", en: "Software that many different websites run" },
    answers: {
      key: {
        fr: "Seulement ceux qui ont le lien",
        en: "Only people with the link",
        source: `${PRIVATEBIN_CODE}/README.md?plain=1#L46-L51`,
      },
      free: {
        fr: "Jusqu'à 10\u00a0Mo de texte et aucun fichier, sauf si le site en décide autrement",
        en: "Up to 10\u00a0MB of text and no files, unless the site decides otherwise",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L34-L48`,
      },
      reads: {
        fr: "Sans limite, ou une seule fois si vous cochez l'option",
        en: "No limit, or just once if you choose to",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L37-L38`,
      },
      drop: {
        fr: "On peut rouvrir le lien, sauf s'il ne devait s'ouvrir qu'une fois",
        en: "You can reopen the link, unless it was set to open only once",
        source: `${PRIVATEBIN_CODE}/lib/Model/Paste.php#L75-L80`,
      },
      preview: {
        fr: "Non, car la page demande de confirmer quand le lien ne s'ouvre qu'une fois",
        en: "No, because the page asks you to confirm when the link opens only once",
        source: `${PRIVATEBIN_CODE}/CHANGELOG.md?plain=1#L199-L202`,
      },
      check: {
        fr: "Oui, si vous l'installez vous-même, mais rien ne le garantit sur le site de quelqu'un d'autre",
        en: "Yes, if you install it yourself, but nothing guarantees it on someone else's site",
        source: `${PRIVATEBIN_CODE}/README.md?plain=1#L34-L35`,
      },
      lifetime: {
        fr: "Sans limite si le site le permet",
        en: "No limit if the site allows it",
        source: `${PRIVATEBIN_CODE}/cfg/conf.sample.php#L154-L170`,
      },
      request: {
        fr: "Nous n'avons pas trouvé cette fonction",
        en: "We didn't find this feature",
        source: `${PRIVATEBIN_CODE}/README.md`,
      },
      record: {
        fr: "Depuis 2012, d'abord sous le nom de ZeroBin, avec un audit indépendant de 4\u00a0heures en 2014",
        en: "Since 2012, first as ZeroBin, with a four-hour independent audit in 2014",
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
        en: "Only people with the link",
        source: `${YOPASS_CODE}/README.md?plain=1#L36-L39`,
      },
      free: {
        fr: "10\u00a0000\u00a0caractères, ou un fichier de 512\u00a0Ko, sauf si la personne qui l'installe change ces limites",
        en: "10,000\u00a0characters, or a 512\u00a0KB file, unless whoever runs it changes the limits",
        source: `${YOPASS_CODE}/server/src/config.rs#L81-L86`,
      },
      reads: {
        fr: "Une seule fois, ou sans limite si vous changez ce réglage",
        en: "Just once, or with no limit if you change that setting",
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
        fr: "7\u00a0jours, ou plus si la personne qui l'installe le permet",
        en: "7\u00a0days, or longer if whoever runs it allows it",
        source: `${YOPASS_CODE}/server/src/util.rs#L202-L210`,
      },
      request: {
        fr: "Oui, avec une licence payante",
        en: "Yes, with a paid license",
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
export const UNREAD: Wording = { fr: "Nous ne l'avons pas encore comparé aux autres.", en: "We haven't compared it with the others yet." };

/** Des services proches du nôtre, que le tableau ne détaille pas. Sans aucun fait, la page dit `UNREAD`. */
export const ELSEWHERE: readonly { name: string; url: string; facts: readonly Fact[] }[] = [
  // Très connu, mais son site refuse les lectures automatiques : à lire à la main avant de lui donner sa colonne.
  { name: "Privnote", url: "https://privnote.com/", facts: [] },
  {
    name: "Send",
    url: "https://send.vis.ee/",
    facts: [
      {
        fr: "On peut y envoyer jusqu'à 2,5\u00a0Go de fichiers sans compte",
        en: "You can send up to 2.5\u00a0GB of files without an account",
        source: "https://send.vis.ee/",
      },
      {
        fr: "Un téléchargement coupé ne compte pas, on peut donc recommencer",
        en: "A download that gets cut off doesn't count, so you can start again",
        source: `${SEND_CODE}/server/routes/download.js#L22-L38`,
      },
    ],
  },
  {
    name: "Cryptgeon",
    url: "https://cryptgeon.org/",
    facts: [
      {
        fr: "On peut y envoyer un texte, ou environ 37\u00a0Mo de fichiers, sans compte",
        en: "You can send text, or about 37\u00a0MB of files, without an account",
        source: "https://cryptgeon.org/",
      },
      {
        fr: "Le lien ne s'ouvre qu'une fois, sauf si vous changez ce réglage",
        en: "The link opens only once, unless you change that setting",
        source: `${CRYPTGEON_CODE}/packages/frontend/src/lib/views/Create.svelte#L19-L24`,
      },
    ],
  },
  {
    name: "PrivSend",
    url: "https://privsend.app/",
    facts: [
      {
        fr: "On peut y envoyer un texte, ou 25\u00a0Mo de fichiers, sans compte",
        en: "You can send text, or 25\u00a0MB of files, without an account",
        source: "https://privsend.app/how",
      },
      {
        fr: "Si un téléchargement coupe, on peut réessayer pendant 60\u00a0minutes au plus, tant que la page reste ouverte",
        en: "If a download gets cut off, you can try again for up to 60\u00a0minutes, as long as you keep the page open",
        source: `${PRIVSEND_CODE}/static/reveal.js#L164-L193`,
      },
      {
        fr: "On peut aussi s'en servir pour demander un mot de passe à quelqu'un",
        en: "You can also use it to ask someone for a password",
        source: "https://privsend.app/drops",
      },
      {
        fr: "Il explique comment vérifier que son site correspond bien au code source publié",
        en: "It explains how to check that its site matches the published source code",
        source: "https://privsend.app/verify",
      },
    ],
  },
];
