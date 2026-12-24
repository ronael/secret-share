import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";

/**
 * Les textes de la page d'accueil et du pied de page, en français : la référence des autres langues.
 * Des phrases qu'on dirait à voix haute : un titre annonce ce qui suit, il n'est pas une formule.
 */
export function landingFr(f: Format) {
  const shortest = Math.min(...projectConfig.ttl.optionsSeconds);
  const longest = Math.max(...projectConfig.ttl.optionsSeconds);
  return {
    hero: {
      /** Le titre est une seule phrase, coupée en deux tons. */
      lead: "Envoyez un mot de passe",
      soft: "sans le laisser traîner.",
      intro: "Vous envoyez un lien à la place du mot de passe. Il s'ouvre une seule fois, puis le mot de passe est effacé. Dans votre messagerie, il ne reste qu'un lien qui ne marche plus.",
      facts: { free: "Gratuit, sans compte", encrypted: "Chiffré de bout en bout", europe: "Stocké en Europe", source: "Code source public" },
      learnMore: "Comment ça marche",
      /** Sous le formulaire : c'est parfois l'autre qui a le mot de passe. */
      receive: { question: "Vous attendez un mot de passe\u00a0?", action: "Demandez-\u2060le avec un lien" },
      viewSource: "Voir le code source",
    },
    demo: {
      title: "Exemple",
      nothingSent: "Rien n'est envoyé",
      label: "Votre secret",
      placeholder: "Écrivez quelque chose",
      /** Le texte de départ de l'essai. */
      sample: "Code de la porte\u00a0: 4821B",
      kept: "Ce que recevrait notre serveur",
      link: "Le lien que vous enverriez",
      linkNote: "La clé est après le #. Les navigateurs n'envoient jamais cette partie au serveur.",
    },
    steps: {
      title: "Comment ça marche",
      /** `{mail}`, dans la dernière étape : le lien vers la page qui en parle. */
      mail: "Un mot de passe envoyé par mail",
      items: [
        {
          title: "Vous collez le mot de passe",
          body: "Votre navigateur (Chrome, Safari…) le chiffre avant l'envoi, avec une clé tirée au hasard (AES-\u2060256). Nous ne recevons qu'un texte illisible, sans la clé.",
        },
        {
          title: "Vous envoyez un lien temporaire",
          body: "Votre destinataire reçoit la clé avec le lien, après le #. Les navigateurs n'envoient jamais cette partie aux sites, donc nous ne la voyons pas. Vous gardez aussi un lien de suivi, qui dit si l'autre a été ouvert. Tant qu'il ne l'a pas été, vous pouvez tout effacer si vous vous êtes trompé de personne.",
        },
        {
          title: "Il s'ouvre une seule fois",
          body: `Votre destinataire lit le mot de passe, et nous supprimons notre copie dès que son navigateur l'a reçu. Si personne n'ouvre le lien, nous la supprimons au bout du délai que vous avez choisi, de ${f.duration(shortest)} à ${f.duration(longest)}. {mail} reste dans les deux messageries tant que personne ne l'efface.`,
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
      title: "Votre destinataire n'a rien à installer",
      body: "Dites-\u2060lui que le lien vient de vous. Il clique sur un bouton, sans compte, et copie le mot de passe avant de fermer la page. Si la page annonce que le lien a déjà servi, changez le mot de passe.",
      /** L'essai à deux : les mots sont ceux de la vraie page, test/node/i18n.test.ts vérifie l'accord. */
      trial: {
        visitors: { recipient: "Votre destinataire", stranger: "Quelqu'un d'autre qui a le lien" },
        sealed: "Texte chiffré",
        decrypted: "Déchiffré sur cet appareil",
        late: "Ce lien a déjà servi et ne marche plus.",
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
      body: `Déposez-\u2060en un ou plusieurs, jusqu'à ${f.size(projectConfig.limits.fileMaxBytes)} en tout. Votre navigateur les chiffre avant l'envoi, et nous ne voyons même pas leur nom.`,
      sampleName: "contrat-signé.pdf",
      sampleSize: f.size(2_600_000),
      rounded: "taille arrondie à 64\u00a0Ko près",
      chunks: (count: number) =>
        `Le fichier part en ${count} morceaux de 64\u00a0Ko, chiffrés un par un. S'il en manque un, ou si l'un d'eux a été modifié, la personne qui ouvre le fichier en est avertie.`,
    },
    /** Demander un secret, au lieu de l'envoyer. */
    ask: {
      title: "Quelqu'un doit vous envoyer un mot de passe\u00a0?",
      body: "Envoyez-\u2060lui un lien. Il écrit le mot de passe sur la page qui s'ouvre, sans compte ni application, et nous ne pouvons pas le lire.",
      action: "Demander un mot de passe",
      sample: "Wi-Fi du bureau\u00a0: tulipe-4821",
      links: {
        sent: { place: "Chez votre client", name: "Le lien que vous envoyez", right: "Il sert à répondre une fois, et ne permet pas de lire la réponse." },
        kept: { place: "Chez vous", name: "Le lien que vous gardez", right: "Il ouvre la réponse, une seule fois." },
      },
    },
    server: {
      title: "Ce qu'un pirate trouverait chez nous",
      record: "Il aurait des secrets chiffrés, mais pas leur clé. Voici tout ce que nous gardons d'un texte en attente.",
      rows: {
        id: { label: "identifiant", note: "Tiré au hasard, il ne dit rien du contenu." },
        hash: { label: "empreinte", note: "Sert à vérifier que la personne a bien le lien." },
        follow: { label: "suivi", note: "La même chose pour votre lien de suivi, qui permet d'effacer, pas de lire." },
        content: { label: "contenu", note: "Votre texte chiffré, illisible sans la clé." },
        attempts: { label: "essais", note: "Après ce nombre d'erreurs sur la phrase de passe, le contenu est effacé." },
        expiry: { label: "expiration", note: "Passé ce délai, le contenu est effacé." },
      },
      neverTitle: "Ce qu'il n'aurait pas",
      never: [
        "Votre texte en clair",
        "Le nom, le type et la taille exacte d'un fichier",
        "La clé, puisqu'elle est dans le lien",
        "La phrase de passe, si vous en avez mis une",
      ],
      fullAccess: `Une fois le lien ouvert, nous ne gardons pendant ${f.duration(projectConfig.limits.tombstoneSeconds)} qu'une ligne sans contenu, qui sert à dire pourquoi le lien ne marche plus.`,
      limitsTitle: "Ce que nous ne pouvons pas empêcher",
      limits: {
        device: {
          title: "Un logiciel espion lit l'écran",
          body: "Installé sur l'un des deux appareils, il voit le mot de passe quand il s'affiche. Le chiffrement n'y change rien.",
        },
        link: {
          title: "Quelqu'un ouvre le lien avant la bonne personne",
          body: "Le premier qui clique lit le mot de passe. Votre destinataire s'en rend compte, mais trop tard. Pour l'éviter, ajoutez une phrase de passe et donnez-\u2060la par téléphone.",
        },
        code: {
          title: "Un pirate modifie ce site",
          body: "À chaque visite, ce site envoie à votre navigateur le programme qui chiffre. Un pirate qui le modifierait pourrait lire ce que vous envoyez. Un contrôle automatique compare chaque jour ce programme au code public, mais un pirate prudent pourrait lui montrer le bon et vous en envoyer un autre.",
        },
        traces: {
          title: "Notre hébergeur voit votre adresse IP",
          body: "Cloudflare, qui est américain, voit l'adresse IP et l'heure de chaque visite, comme tout hébergeur. Nous ne les enregistrons pas, et ce que vous envoyez est chiffré avant d'arriver chez lui.",
        },
      },
      /** Le chemin vers la page qui en dit plus (`pages.trust`). */
      trust: "Comment vérifier ce site, et qui le tient",
    },
    proof: {
      title: "Regardez ce que nous recevons",
      body: "Tapez un mot ou collez une page entière. Dans les deux cas, notre serveur recevrait le même nombre d'octets, tous illisibles. Il ne saurait même pas si votre texte est long ou court.",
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
        body: "Une seule voit le mot de passe. Un test le vérifie à chaque modification du code.",
        action: "Lire le test",
      },
      daily: {
        title: "Le site est-\u2060il conforme à son code source\u00a0?",
        body: "Chaque jour, une machine de GitHub reconstruit le code public et compare chaque fichier à celui de ce site.",
        action: "Voir les contrôles",
      },
    },
    openSource: {
      title: "Le code source du site est public",
      body: "Tout le code est sur GitHub, sous licence MIT. Ces commandes reconstruisent la dernière version et la comparent, fichier par fichier, à ce que le site vous envoie.",
      private: "Sur ce site, la création de secrets est réservée. Vous pouvez installer le vôtre sur votre propre compte Cloudflare.",
      viewSource: "Voir le code source",
      terminal: "Vérifier la version en ligne",
      /** Création réservée : le contrôle, qui n'a pas de compte, n'essaie aucun secret. */
      expected: `Si tout va bien, la réponse dit que le site est conforme. Cela veut dire que ses fichiers sont les mêmes que ceux que vous venez de construire, et que ${projectConfig.creation === "public" ? "deux secrets d'essai ne se sont ouverts qu'une fois chacun" : "la page où l'on crée est fermée à qui n'est pas admis"}.`,
    },
    /** Le tableau court. Ses réponses sont dans src/project/comparison.ts. */
    compare: {
      title: "Quelle différence avec Onetime Secret\u00a0?",
      body: "Nous avons comparé ces services sur les mêmes points. Selon ce que vous cherchez, un autre que le nôtre peut mieux vous convenir.",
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
      sentPassword: "Peut-\u2060on envoyer un mot de passe par mail\u00a0?",
      trust: "Peut-\u2060on nous faire confiance\u00a0?",
    },
  };
}

export type LandingMessages = ReturnType<typeof landingFr>;
