import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";

/**
 * Les textes de la page d'accueil et du pied de page, en français : la référence des autres langues.
 * Des phrases qu'on dirait à voix haute : un titre annonce ce qui suit, il n'est pas une formule.
 */
export function landingFr(f: Format) {
  return {
    hero: {
      /** Le titre est une seule phrase, coupée en deux tons. */
      lead: "Envoyez un mot de passe",
      soft: "sans le laisser traîner.",
      intro: "Collez-\u2060le ici et envoyez le lien. Il s'ouvre une seule fois, puis le mot de passe est effacé. Dans votre messagerie, il ne reste qu'un lien qui ne mène plus à rien.",
      facts: { free: "Gratuit, sans compte", encrypted: "Chiffré de bout en bout", europe: "Stocké en Europe", source: "Code public" },
      learnMore: "Comment ça marche",
      /** Sous le formulaire : c'est parfois l'autre qui a le mot de passe. */
      receive: { question: "Vous attendez un mot de passe\u00a0?", action: "Demandez-\u2060le avec un lien" },
      viewSource: "Voir le code source",
    },
    demo: {
      title: "Essayez ici",
      nothingSent: "Rien n'est envoyé",
      label: "Votre secret",
      placeholder: "Écrivez quelque chose",
      /** Le texte de départ de l'essai. */
      sample: "Code de la porte\u00a0: 4821B",
      kept: "Ce que reçoit notre serveur",
      link: "Le lien que vous enverriez",
      linkNote: "La clé est après le #. Les navigateurs n'envoient jamais cette partie au serveur.",
    },
    steps: {
      title: "Comment ça marche",
      items: [
        {
          title: "Vous collez le mot de passe",
          body: "Avant de l'envoyer, votre navigateur le chiffre avec une clé tirée au hasard (AES-\u2060256). Nous ne recevons qu'une suite de caractères, que personne ne peut lire sans cette clé.",
        },
        {
          title: "Vous envoyez le lien",
          body: "La clé est dans le lien, après le #. Un navigateur n'envoie jamais cette partie d'une adresse, donc nous ne la voyons pas. Vous gardez aussi un lien de suivi, pour savoir si le mot de passe a été lu ou pour l'effacer avant.",
        },
        {
          title: "Il s'ouvre une fois, puis tout est effacé",
          body: "Le mot de passe s'affiche chez la personne, et nous supprimons notre copie dès que son navigateur l'a reçu. Si quelqu'un rouvre le lien plus tard, il n'y a plus rien à lire.",
        },
      ],
    },
    scene: {
      places: ["Votre navigateur", "Votre messagerie", "Chez le destinataire"],
      encrypts: "Le code est chiffré avant l'envoi.",
      /** Le mot écrit en grand, suivi du # : la clé vit après. */
      link: "lien",
      you: "Vous",
      recipient: "Destinataire",
      decrypted: "Déchiffré avec la clé du lien.",
      dead: "Ce lien ne s'ouvre plus.",
      server: "Notre serveur",
      noise: "Illisible sans la clé",
      erased: "Copie effacée",
    },
    /** Ce que voit la personne qui reçoit le lien. */
    received: {
      title: "Rien à installer pour celui qui reçoit le lien",
      body: "Il voit un bouton, il clique, et le mot de passe s'affiche. Il n'a pas de compte à créer non plus. Si quelqu'un a ouvert le lien avant lui, la page le lui dit, et vous savez qu'il faut changer le mot de passe.",
      /** L'essai à deux : les mots sont ceux de la vraie page, test/node/i18n.test.ts vérifie l'accord. */
      trial: {
        visitors: { recipient: "Votre destinataire", stranger: "Quelqu'un d'autre qui a le lien" },
        sealed: "Texte chiffré",
        decrypted: "Déchiffré sur cet appareil",
        late: "Ce secret a déjà été lu. Il n'existe plus.",
        open: "Ouvrir le secret",
        outcomes: { read: "Lu", late: "Trop tard" },
        start: "Ouvrez le lien d'un côté, puis de l'autre.",
        stories: {
          recipient: {
            one: "Votre destinataire a lu le code, et nous avons effacé notre copie. Essayez maintenant d'ouvrir le lien de l'autre côté.",
            both: "Celui qui retrouve ce lien dans une vieille conversation ne peut plus rien en faire.",
          },
          stranger: {
            one: "Quelqu'un est passé avant. Ouvrez maintenant le lien chez votre destinataire.",
            both: "Votre destinataire voit que le lien a déjà servi. Il vous prévient, et vous changez le code.",
          },
        },
        restart: "Recommencer",
      },
    },
    files: {
      title: "Ça marche aussi avec des fichiers",
      body: `Déposez-\u2060en un ou plusieurs, jusqu'à ${f.size(projectConfig.limits.fileMaxBytes)} en tout. Votre navigateur les chiffre avant l'envoi, et nous ne voyons ni leur nom, ni leur type, ni leur taille exacte.`,
      sampleName: "contrat-signé.pdf",
      sampleSize: f.size(2_600_000),
      rounded: "taille arrondie à 64\u00a0Ko près",
      chunks: (count: number) =>
        `Le fichier part en ${count} morceaux de 64\u00a0Ko, chiffrés un par un. S'il en manque un, ou si quelqu'un en a modifié un, la personne qui ouvre le lien en est avertie.`,
    },
    /** Demander un secret, au lieu de l'envoyer. */
    ask: {
      title: "Quelqu'un doit vous envoyer un mot de passe\u00a0?",
      body: "Envoyez-\u2060lui un lien de demande. Il écrit le mot de passe sur la page, sans compte ni application, et personne d'autre que vous ne peut le lire, nous compris.",
      action: "Demander un mot de passe",
      sample: "Wi-Fi du bureau\u00a0: tulipe-4821",
      links: {
        sent: { place: "Chez votre client", name: "Le lien que vous envoyez", right: "Il sert à répondre une fois, et ne permet pas de lire la réponse." },
        kept: { place: "Chez vous", name: "Le lien que vous gardez", right: "C'est le seul qui ouvre la réponse, et une seule fois." },
      },
    },
    server: {
      title: "Si quelqu'un pirate notre serveur",
      record: "Voici tout ce qu'il trouve pour un texte qui attend d'être lu",
      rows: {
        id: { label: "identifiant", note: "Tiré au hasard, il ne dit rien du contenu." },
        hash: { label: "empreinte", note: "Sert à vérifier que la personne a bien le lien." },
        follow: { label: "suivi", note: "La même chose pour votre lien de suivi, qui permet d'effacer, pas de lire." },
        content: { label: "contenu", note: "Votre texte chiffré, illisible sans la clé." },
        attempts: { label: "essais", note: "Le nombre d'erreurs permises sur la phrase de passe." },
        expiry: { label: "expiration", note: "Passé ce délai, le contenu est effacé." },
      },
      neverTitle: "Ce qu'il n'aurait pas",
      never: [
        "Votre texte en clair",
        "Le nom, le type et la taille exacte d'un fichier",
        "La clé, puisqu'elle est dans le lien",
        "La phrase de passe, si vous en avez mis une",
      ],
      fullAccess: `Même en copiant toute la base, il ne pourrait lire aucun secret. Et une fois le lien ouvert, nous ne gardons pendant ${f.duration(projectConfig.limits.tombstoneSeconds)} qu'une ligne sans contenu, qui sert à dire pourquoi le lien ne marche plus.`,
      limitsTitle: "Ce que nous ne pouvons pas empêcher",
      limits: {
        device: {
          title: "Un logiciel espion lit l'écran",
          body: "S'il y en a un sur votre appareil ou sur celui de la personne, il voit le mot de passe quand il s'affiche. Le chiffrement n'y change rien.",
        },
        link: {
          title: "Quelqu'un ouvre le lien avant la bonne personne",
          body: "Le premier qui clique lit le mot de passe. Vous le saurez tous les deux, elle en trouvant un lien déjà utilisé, vous par votre lien de suivi. Pour l'éviter, ajoutez une phrase de passe et donnez-\u2060la par téléphone.",
        },
        code: {
          title: "Un pirate modifie ce site",
          body: "C'est ce site qui envoie, à chaque visite, le programme de chiffrement. Nous publions ce programme, et GitHub le compare chaque jour à la version en ligne. Cela repère une modification servie à tout le monde, mais pas un pirate qui ne viserait que quelques visiteurs.",
        },
        traces: {
          title: "Notre hébergeur voit votre adresse IP",
          body: "Comme tout hébergeur, Cloudflare voit l'adresse IP et l'heure de chaque visite. Nous n'en tenons aucun journal, et ni lui ni nous ne pouvons lire ce que vous envoyez.",
        },
      },
      /** Le chemin vers la page qui en dit plus (`pages.trust`). */
      trust: "Comment vérifier un site comme le nôtre",
    },
    proof: {
      title: "Voyez ce que reçoit notre serveur",
      body: "Tapez un mot ou collez une page entière. Dans les deux cas, il reçoit le même nombre d'octets, tous illisibles. Il ne peut même pas savoir si votre texte est long ou court.",
      label: "Votre texte",
      placeholder: "Écrivez ou collez un texte",
      examples: "Exemples à essayer",
      /** Trois textes de plus en plus longs ; le dernier est celui de la page d'accueil. */
      code: { label: "Un code", short: "Code", text: "4821B" },
      message: {
        label: "Un message",
        short: "Message",
        text: "Le code de la porte est 4821B. Les clés du garage sont chez la voisine, sonne avant huit heures.",
      },
      page: { label: "Une page", short: "Page" },
      unpadded: (size: string) => `Sans cette précaution, il recevrait ${size} et connaîtrait la longueur exacte de votre texte.`,
      once: {
        title: "Et si vingt personnes cliquent en même temps\u00a0?",
        body: "Une seule voit le mot de passe. Un test refait cette course à chaque modification du code.",
        action: "Lire le test",
      },
      daily: {
        title: "Le site envoie-\u2060t-\u2060il bien le code publié\u00a0?",
        body: "Chaque jour, GitHub reconstruit le code public et compare chaque fichier à celui de ce site.",
        action: "Voir les contrôles",
      },
    },
    openSource: {
      title: "Vérifiez vous-\u2060même le code du site",
      body: "Tout le code est sur GitHub, sous licence MIT. Ces commandes reconstruisent la dernière version et la comparent, fichier par fichier, à ce que le site vous envoie. Si le terminal n'est pas votre fort, GitHub fait le même contrôle chaque jour et publie le résultat.",
      private: "Sur ce site, la création de secrets est réservée. Vous pouvez installer le vôtre sur votre propre compte Cloudflare.",
      viewSource: "Voir le code source",
      terminal: "Vérifier la version en ligne",
      /** Création réservée : le contrôle, qui n'a pas de compte, n'essaie aucun secret. */
      expected: `Si tout va bien, la réponse dit que le site est conforme\u00a0: ses fichiers sont ceux que vous venez de construire, et ${projectConfig.creation === "public" ? "deux secrets d'essai ne s'y ouvrent qu'une fois" : "la page où l'on crée est fermée à qui n'est pas admis"}.`,
    },
    /** Le tableau court. Ses réponses sont dans src/project/comparison.ts. */
    compare: {
      title: "Onetime Secret, Password Pusher… lequel choisir\u00a0?",
      body: "Nous avons posé les mêmes questions à chaque service. Selon ce que vous cherchez, un autre que le nôtre peut mieux vous convenir.",
      /** `{date}` : le jour de la lecture. */
      caption: "Comparaison faite par nous le {date}, d'après ce que chaque service publie.",
      corner: "Question",
      action: "Voir toute la comparaison",
      more: "Elle compte plus de services et de questions, avec la source de chaque réponse.",
      /** `{names}` : des services que la comparaison cite sans les détailler. */
      elsewhere: "Elle parle aussi de {names}.",
    },
    closing: {
      title: "Essayez, c'est gratuit et sans compte",
      create: "Créer un lien",
    },
    footer: {
      license: "logiciel libre, licence MIT",
      /** Le commit en ligne, puis les contrôles : deux liens vers GitHub. */
      version: "Version {commit}, {checked}",
      checked: "contrôlée chaque jour",
      nav: "Liens du site",
      groups: { service: "Le service", project: "Le projet", reading: "À lire" },
      source: "Code source",
      security: "Signaler une faille",
      abuse: "Signaler un lien abusif",
      legal: "Mentions légales",
      create: "Envoyer un mot de passe",
      request: "Demander un mot de passe",
      createPrivate: "Créer un secret (accès réservé)",
      compare: "Comparer les services",
      sentPassword: "Où reste un mot de passe envoyé\u00a0?",
      trust: "Peut-\u2060on nous faire confiance\u00a0?",
    },
  };
}

export type LandingMessages = ReturnType<typeof landingFr>;
