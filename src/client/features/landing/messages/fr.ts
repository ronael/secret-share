import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";

/**
 * Les textes de la page d'accueil et du pied de page, en français : la référence des autres langues.
 * Des phrases qu'on dirait à voix haute : un titre annonce ce qui suit, il n'est pas une formule.
 */
export function landingFr(f: Format) {
  const { checked, free, legal } = projectConfig;
  const shortest = Math.min(...projectConfig.ttl.optionsSeconds);
  const longest = Math.max(...projectConfig.ttl.optionsSeconds);
  return {
    hero: {
      /** Le titre est une seule phrase, coupée en deux tons. */
      lead: "Envoyez un mot de passe",
      soft: "sans le laisser traîner.",
      intro: "Vous envoyez un lien à la place du mot de passe. Il s'ouvre une seule fois, puis le mot de passe est effacé. Dans votre messagerie, il ne reste qu'un lien qui ne marche plus.",
      facts: {
        account: free ? "Gratuit, sans compte" : "Sans compte",
        source: "Code source public",
        encrypted: "Chiffré de bout en bout",
        /** Le réglage de Cloudflare qui y garde les données ; ailleurs, seul qui tient la machine sait où elle est. */
        storage: legal.host === null ? "Rien à installer" : "Stocké en Europe",
      },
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
          body: "Avant l'envoi, votre navigateur (Chrome, Safari…) le chiffre\u00a0: il en fait un texte illisible, qu'on ne peut relire qu'avec une clé. Nous recevons ce texte, mais jamais la clé.",
        },
        {
          title: "Vous envoyez le lien",
          body: "La clé se trouve au bout du lien, après le signe\u00a0#. Les navigateurs n'envoient jamais cette partie aux sites, donc nous ne la voyons pas. Vous pouvez aussi garder un lien de suivi, pour savoir si votre lien a été ouvert. Tant qu'il ne l'a pas été, vous pouvez effacer le mot de passe, par exemple si vous vous êtes trompé de personne.",
        },
        {
          title: "Il s'ouvre une seule fois",
          body: `Votre destinataire lit le mot de passe, et nous supprimons notre copie dès que son navigateur l'a reçu. Si personne n'ouvre le lien, nous la supprimons au bout du temps que vous avez choisi, de ${f.duration(shortest)} à ${f.duration(longest)}. {mail}, lui, reste dans les deux messageries tant que personne ne l'efface.`,
        },
      ],
    },
    scene: {
      places: ["Votre navigateur", "Votre messagerie", "Chez le destinataire"],
      encrypts: "Votre texte est chiffré avant l'envoi.",
      /** Le mot écrit en grand, suivi du # : la clé vit après. */
      link: "lien",
      you: "Vous",
      recipient: "Destinataire",
      decrypted: "Déchiffré avec la clé du lien.",
      dead: "Ce lien ne marche plus.",
      server: "Notre serveur",
      noise: "Illisible sans la clé",
      erased: "Copie effacée",
    },
    /** Ce que voit la personne qui reçoit le lien. */
    received: {
      title: "Votre destinataire n'a rien à installer",
      body: "Dites-\u2060lui que le lien vient de vous. Il n'a pas besoin de compte\u00a0: il clique sur un bouton, copie le mot de passe, puis ferme la page. S'il vous dit que le lien a déjà servi alors qu'il ne l'a jamais ouvert, quelqu'un d'autre l'a fait avant lui. Changez alors le mot de passe.",
      /** L'essai à deux : les mots sont ceux de la vraie page, test/node/i18n.test.ts vérifie l'accord. */
      trial: {
        visitors: { recipient: "Votre destinataire", stranger: "Quelqu'un d'autre qui a le lien" },
        sealed: "Texte chiffré",
        decrypted: "Déchiffré sur cet appareil",
        late: "Ce lien a déjà servi et ne marche plus.",
        open: "Ouvrir le secret",
        outcomes: { read: "Lu", late: "Trop tard" },
        start: "Ouvrez le secret d'un côté, puis de l'autre.",
        stories: {
          recipient: {
            one: "Votre destinataire a lu le code, et nous avons effacé notre copie. Essayez maintenant d'ouvrir le lien de l'autre côté.",
            both: "Si quelqu'un retrouve ce lien dans une vieille conversation, il ne pourra rien en faire.",
          },
          stranger: {
            one: "Quelqu'un d'autre a ouvert le lien en premier. Ouvrez-\u2060le maintenant chez votre destinataire.",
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
      rounded: "Nous ne voyons que sa taille approximative",
      chunks: (count: number) =>
        `Ce fichier est découpé en ${count} morceaux, chiffrés un par un. S'il en manque un, ou si quelqu'un en modifie un, la page le dit à la personne qui l'ouvre.`,
    },
    /** Demander un secret, au lieu de l'envoyer. */
    ask: {
      title: "Quelqu'un doit vous envoyer un mot de passe\u00a0?",
      body: "Envoyez-\u2060lui un lien. Il écrit le mot de passe sur la page qui s'ouvre, sans compte ni application, et nous ne pouvons pas le lire.",
      action: "Demander un mot de passe",
      sample: "Wi-Fi du bureau\u00a0: tulipe-4821",
      links: {
        sent: { place: "Chez lui", name: "Le lien que vous envoyez", right: "Il permet de répondre une fois, mais pas de lire la réponse." },
        kept: { place: "Chez vous", name: "Le lien que vous gardez", right: "Il ouvre la réponse, une seule fois." },
      },
    },
    server: {
      title: "Ce qu'un pirate trouverait chez nous",
      record: "Il aurait des secrets chiffrés, mais pas leur clé. Voici ce que nous gardons d'un texte que personne n'a encore ouvert.",
      rows: {
        id: { label: "référence", note: "Tirée au hasard, elle ne dit rien du contenu." },
        hash: { label: "contrôle", note: "Sert à vérifier que la personne qui ouvre le secret a bien le lien." },
        follow: { label: "suivi", note: "Sert à reconnaître votre lien de suivi, qui permet d'effacer le texte, mais pas de le lire." },
        content: { label: "contenu", note: "Votre texte chiffré (AES-\u2060256), illisible sans la clé." },
        attempts: { label: "essais", note: "Après ce nombre d'essais ratés, le contenu est effacé." },
        expiry: { label: "expiration", note: "Passé ce délai, le contenu est effacé." },
      },
      neverTitle: "Ce que le pirate n'aurait pas",
      never: [
        "Votre texte en clair",
        "Le nom, le type et la taille exacte d'un fichier",
        "La clé, qui est dans le lien",
        "La phrase de passe, si vous en avez mis une",
      ],
      fullAccess: `Une fois le lien ouvert, le texte est effacé. Pendant ${f.duration(projectConfig.limits.tombstoneSeconds)}, nous retenons pourquoi le lien ne marche plus, pour le dire à quelqu'un qui l'ouvrirait encore.`,
      limitsTitle: "Ce que nous ne pouvons pas empêcher",
      limits: {
        device: {
          title: "Un logiciel espion qui lit l'écran",
          body: "S'il est installé sur votre appareil ou sur celui de votre destinataire, il voit le mot de passe quand il s'affiche. Le chiffrement n'y change rien.",
        },
        link: {
          title: "Quelqu'un qui ouvre le lien avant la bonne personne",
          body: "Le premier qui clique lit le mot de passe. Le plus souvent, votre destinataire s'en rend compte, mais trop tard. Vous pouvez l'éviter en ajoutant une phrase de passe, que vous donnerez par téléphone.",
        },
        code: checked
          ? {
              title: "Un pirate qui modifie ce site",
              body: "À chaque visite, ce site envoie à votre navigateur le programme qui chiffre. Un pirate qui le modifierait pourrait lire ce que vous envoyez. Un contrôle automatique vérifie ce programme chaque jour, mais un pirate habile pourrait tromper ce contrôle.",
            }
          : {
              title: "Quelqu'un qui modifie ce site",
              body: `À chaque visite, ce site envoie à votre navigateur le programme qui chiffre. Un pirate, ou la personne qui tient ce site, pourrait le modifier pour lire ce que vous envoyez. N'envoyez rien ici si vous ne faites pas confiance à ${legal.operator ?? "cette personne"}.`,
            },
        traces:
          legal.host === null
            ? {
                title: "Quelqu'un qui garde votre adresse IP",
                body: "Comme tout site, celui-ci reçoit votre adresse IP à chaque visite. Le service ne l'enregistre pas, mais la personne qui tient ce site, ou son hébergeur, peut la voir et la garder. Ce que vous envoyez, lui, arrive déjà chiffré.",
              }
            : {
                title: "Notre hébergeur, qui voit votre adresse IP",
                body: "Ce site est installé chez Cloudflare, une entreprise américaine. Comme tout hébergeur, elle voit l'adresse IP et l'heure de chaque visite, et nous en montre des statistiques pour les 30\u00a0derniers jours environ. Nous n'enregistrons pas cette adresse nous-\u2060mêmes, et ce que vous envoyez est chiffré avant d'arriver chez elle.",
              },
      },
      /** Le chemin vers la page qui en dit plus (`pages.trust`). */
      trust: "Comment vérifier ce site, et qui le tient",
    },
    proof: {
      title: "Regardez ce que nous recevons",
      body: "Que vous envoyiez un mot ou une page entière, notre serveur reçoit toujours la même quantité de caractères illisibles. Il ne sait même pas si votre texte est long ou court.",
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
      unpadded: (size: string) => `Votre navigateur donne la même taille à tous les textes avant de les chiffrer. Sinon, notre serveur recevrait ${size}, et connaîtrait la longueur exacte du vôtre.`,
      once: {
        title: "Et si vingt personnes cliquent en même temps\u00a0?",
        body: "Une seule voit le mot de passe. Un test automatique le vérifie chaque fois que nous modifions le site.",
        action: "Lire le test",
      },
      daily: {
        title: "Ce site correspond-\u2060il bien à son code source\u00a0?",
        body: "Le code source, c'est-\u2060à-\u2060dire le texte du programme, est public sur GitHub. Chaque jour, une machine y reconstruit le site à partir de ce texte, puis le compare à celui qui est en ligne, fichier par fichier. Le programme de notre serveur, lui, ne peut pas se vérifier ainsi.",
        action: "Voir les contrôles",
      },
    },
    openSource: {
      title: "Le code source du site est public",
      body: "Tout le code est sur GitHub, sous licence MIT. Si vous êtes à l'aise avec un terminal, lancez ces commandes\u00a0: elles reconstruisent le site à partir du code, puis le comparent, fichier par fichier, à ce que ce site envoie à votre ordinateur.",
      private: "Sur ce site, seules les personnes autorisées peuvent créer un lien. Vous pouvez installer votre propre copie du site, sur votre compte Cloudflare.",
      viewSource: "Voir le code source",
      terminal: "Vérifier la version en ligne",
      /** Création réservée : le contrôle, qui n'a pas de compte, n'essaie aucun secret. */
      expected: `Si tout va bien, la dernière commande répond que le site est conforme à ce code. Elle ${projectConfig.creation === "public" ? "crée aussi deux secrets d'essai, et vérifie que chacun ne s'ouvre qu'une fois" : "vérifie aussi que la page où l'on crée un secret reste fermée à qui n'y a pas droit"}.`,
    },
    /** Le tableau court. Ses réponses sont dans src/project/comparison.ts. */
    compare: {
      title: "Quelle différence avec Onetime Secret et les autres services\u00a0?",
      body: "Voici les réponses aux mêmes questions, service par service. Selon ce que vous cherchez, un autre que le nôtre peut mieux vous convenir.",
      /** `{date}` : le jour de la lecture. */
      caption: "Comparaison faite par nous le {date}, d'après ce que chaque service publie.",
      corner: "Question",
      action: "Voir toute la comparaison",
      more: "Vous y trouverez plus de services et de questions, avec la source de chaque réponse.",
      /** `{names}` : des services que la comparaison cite sans les détailler. */
      elsewhere: "Nous y citons aussi {names}.",
    },
    closing: {
      title: free ? "Essayez, c'est gratuit et sans compte" : "Essayez, sans créer de compte",
      create: "Créer un lien",
    },
    footer: {
      license: "logiciel libre, licence MIT",
      /** Le commit en ligne, puis les contrôles s'il y en a : deux liens vers GitHub. */
      version: checked ? "Version {commit}, {checked}" : "Version {commit}",
      checked: "vérifiée chaque jour",
      nav: "Liens du site",
      groups: { service: "Le service", project: "Le projet", reading: "À lire" },
      source: "Code source",
      security: "Signaler une faille de sécurité",
      abuse: "Signaler un lien illégal",
      legal: "Mentions légales",
      support: "Offrir un café",
      create: "Envoyer un mot de passe",
      request: "Demander un mot de passe",
      createPrivate: "Créer un lien (accès réservé)",
      compare: "Comparer les services",
      sentPassword: "Peut-\u2060on envoyer un mot de passe par mail\u00a0?",
      trust: "Peut-\u2060on nous faire confiance\u00a0?",
    },
  };
}

export type LandingMessages = ReturnType<typeof landingFr>;
