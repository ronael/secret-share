import { projectConfig } from "../../../../project/config/index";
import type { Format } from "../../../i18n/format";

/** Les textes de la page d'accueil et du pied de page, en français : la référence des autres langues. */
export function landingFr(f: Format) {
  return {
    hero: {
      lead: "Un lien, une\u00a0lecture.",
      soft: "Le serveur, lui, ne lit rien.",
      intro: "Mots de passe, clés, fichiers\u00a0: chiffrés dans votre navigateur, lisibles une seule fois, puis effacés.",
      facts: { source: "Code ouvert", europe: "Stocké en Europe", trackers: "Aucun traceur" },
      learnMore: "Comment ça marche",
      /** Sous le formulaire : c'est parfois l'autre qui a le secret. */
      receive: { question: "Un mot de passe à recevoir\u00a0?", action: "Demandez-\u2060le par un lien" },
      viewSource: "Voir le code source",
    },
    demo: {
      title: "Essayez ici",
      nothingSent: "Rien n'est envoyé",
      label: "Votre secret",
      placeholder: "Écrivez quelque chose",
      /** Le texte de départ de l'essai. */
      sample: "Code de la porte\u00a0: 4821B",
      kept: "Ce que garde le serveur",
      link: "Le lien que vous enverriez",
      linkNote: "Après le #, la clé. Les navigateurs ne l'envoient jamais au serveur.",
    },
    proof: {
      lead: "Ne nous croyez pas.",
      soft: "Vérifiez.",
      body: "Écrivez un mot ou collez une page\u00a0: le serveur reçoit toujours la même taille, à l'octet près. Il ne peut pas deviner si votre texte est court ou long.",
      label: "Votre texte",
      placeholder: "Écrivez ou collez un texte",
      examples: "Exemples à essayer",
      /** Trois textes de plus en plus longs ; le dernier est celui de la page d'accueil. */
      code: { label: "Un code", short: "Code", text: "4821B" },
      message: {
        label: "Un message",
        short: "Message",
        text: "Le code de la porte est 4821B. Les clés du garage sont chez la voisine\u00a0: sonne avant huit heures.",
      },
      page: { label: "Une page", short: "Page" },
      unpadded: (size: string) => `Sans cette précaution, il garderait ${size}, et en déduirait la longueur exacte de votre texte.`,
      once: {
        title: "Vingt visiteurs au même instant",
        body: "Un seul obtient le secret. Le test rejoue la scène à chaque changement du code.",
        action: "Lire le test",
      },
      daily: {
        title: "Un contrôle chaque jour",
        body: "Une machine de GitHub reconstruit le code publié et le compare à ce site, fichier par fichier.",
        action: "Voir les contrôles",
      },
    },
    steps: {
      lead: "Le secret ne voyage que chiffré.",
      soft: "La clé, elle, ne passe jamais par le serveur.",
      instead: "Au lieu de\u00a0:",
      items: [
        {
          title: "Chiffré avant de partir.",
          body: "Votre navigateur tire une clé au hasard et s'en sert pour chiffrer le secret (AES-\u2060256). Le serveur ne reçoit que le résultat\u00a0: du bruit, de la même taille pour tous les textes.",
          instead: "un mot de passe collé dans une messagerie, lisible dans l'historique pendant des années.",
        },
        {
          title: "La clé voyage dans le lien.",
          body: "Elle est placée après le #, une partie de l'adresse que les navigateurs n'envoient jamais au serveur. Vous transmettez le lien par le moyen de votre choix.",
          instead: "un e-mail qui garde le secret en clair, sur plusieurs serveurs à la fois.",
        },
        {
          title: "Une lecture, puis plus rien.",
          body: "Le navigateur du destinataire récupère le bruit et le déchiffre avec la clé du lien. Dès que c'est fait, le serveur efface sa copie\u00a0: un second clic ne trouve plus rien.",
          instead: "un fichier partagé qui reste ouvert à quiconque retrouve le lien.",
        },
      ],
    },
    scene: {
      places: ["Votre navigateur", "Votre messagerie", "Chez le destinataire"],
      encrypts: "La clé chiffre votre code avant l'envoi.",
      /** Le mot écrit en grand, suivi du # : la clé vit après. */
      link: "lien",
      you: "Vous",
      recipient: "Destinataire",
      decrypted: "Code déchiffré avec la clé du lien.",
      dead: "Ce lien ne s'ouvre plus.",
      server: "Serveur",
      noise: "Du bruit, sans la clé",
      erased: "Copie effacée",
    },
    /** Ce que voit la personne qui reçoit le lien. */
    received: {
      lead: "Deux personnes, le même lien.",
      soft: "Une seule lit le secret.",
      body: "Votre destinataire n'a rien à installer, ni de compte à créer\u00a0: il clique et il lit. Si quelqu'un est passé avant lui, la page le lui dit, et vous savez qu'il faut changer le mot de passe.",
      /** L'essai à deux : les mots sont ceux de la vraie page, test/node/i18n.test.ts vérifie l'accord. */
      trial: {
        visitors: { recipient: "Votre destinataire", stranger: "Quelqu'un d'autre, avec le même lien" },
        sealed: "Texte chiffré",
        decrypted: "Déchiffré sur cet appareil",
        late: "Ce secret a déjà été lu. Il n'existe plus.",
        open: "Ouvrir le secret",
        outcomes: { read: "Lu une fois", late: "Trop tard" },
        start: "Ouvrez le lien chez l'un, puis chez l'autre.",
        stories: {
          recipient: {
            one: "Votre destinataire l'a lu, et le serveur a effacé sa copie. Et l'autre personne\u00a0?",
            both: "Il n'y a plus rien à lire\u00a0: retrouvé plus tard dans une messagerie, ce lien ne sert à personne.",
          },
          stranger: {
            one: "Quelqu'un est passé en premier. Que voit votre destinataire\u00a0?",
            both: "Il sait tout de suite que le lien a fuité. Il vous prévient, et vous changez ce code.",
          },
        },
        restart: "Recommencer",
      },
    },
    server: {
      lead: "Volé, le stockage ne livre que du bruit.",
      soft: "Voici ce qu'il garde d'un secret.",
      record: "La fiche d'un texte qui attend d'être lu",
      rows: {
        id: { label: "identifiant", note: "Tiré au hasard. Il ne dit rien du contenu." },
        hash: { label: "empreinte", note: "Prouve qu'on détient le lien, sans le révéler." },
        follow: { label: "suivi", note: "Reconnaît votre lien de suivi, qui peut effacer le secret, pas le lire." },
        content: { label: "contenu", note: "Chiffrés. Sans la clé, du bruit." },
        attempts: { label: "essais", note: "Pour la phrase de passe, avant effacement." },
        expiry: { label: "expiration", note: "Passé ce délai, le contenu est effacé." },
      },
      neverTitle: "Ce qu'il ne voit jamais",
      never: [
        "Le secret en clair",
        "Le nom, le type et la taille exacte d'un fichier",
        "La clé, qui reste dans le lien",
        "La phrase de passe, s'il y en a une",
      ],
      fullAccess: `Même avec une copie complète de ce stockage, ces fiches ne permettent de lire aucun secret. Après la lecture, il n'en reste qu'une trace, sans contenu, pendant ${f.duration(projectConfig.limits.tombstoneSeconds)}\u00a0: elle permet de dire pourquoi le lien ne marche plus.`,
      limitsLead: "Ses limites,",
      limitsSoft: "sans détour.",
      limits: {
        device: {
          title: "Un appareil infecté",
          body: "Un logiciel espion sur votre ordinateur ou sur celui du destinataire voit ce qui s'affiche. Aucun chiffrement n'y peut rien.",
        },
        link: {
          title: "Un lien intercepté",
          body: "Qui ouvre le lien en premier lit le secret. Le destinataire le saura, car il trouvera un lien déjà utilisé, et vous aussi, par votre lien de suivi. Une phrase de passe, donnée autrement, ferme cette porte.",
        },
        code: {
          title: "Le code servi à chaque visite",
          body: "Le chiffrement dépend du code que le site envoie à chaque visite. Ce code est public et comparé chaque jour à la version en ligne. Ce contrôle repère une erreur ou une modification grossière, pas un attaquant prudent, qui lui servirait la bonne version et une version piégée aux autres.",
        },
        traces: {
          title: "Les traces de connexion",
          body: "Comme tout hébergeur, Cloudflare voit des adresses IP et des horaires. Le service n'en tient aucun journal, et ni lui ni Cloudflare ne peuvent lire le contenu.",
        },
      },
    },
    files: {
      lead: "Des fichiers aussi.",
      soft: `Jusqu'à ${f.size(projectConfig.limits.fileMaxBytes)} en tout.`,
      body: "Un ou plusieurs par lien, chiffrés morceau par morceau avant l'envoi. Leurs noms, types et tailles exactes voyagent chiffrés avec eux.",
      sampleName: "contrat-signé.pdf",
      sampleSize: f.size(2_600_000),
      rounded: "taille arrondie à 64\u00a0Ko près",
      chunks: (count: number) =>
        `${count} morceaux de 64\u00a0Ko, chiffrés un à un. Le dernier porte une marque de fin\u00a0: impossible d'en modifier un, d'en changer l'ordre ou de couper la fin sans que cela se voie.`,
    },
    /** Demander un secret, au lieu de l'envoyer. */
    ask: {
      lead: "Un mot de passe à recevoir\u00a0?",
      soft: "Envoyez un lien pour le demander.",
      body: "Votre client l'écrit sur la page, sans compte ni application. Il est chiffré pour vous avant de partir\u00a0: ni le service, ni quelqu'un qui verrait passer le lien ne peut le lire.",
      action: "Demander un secret",
      sample: "Wi-Fi du bureau\u00a0: tulipe-4821",
      links: {
        sent: { place: "Chez votre client", name: "Le lien à envoyer", right: "Il permet d'écrire une seule fois, et de ne rien lire." },
        kept: { place: "Chez vous", name: "Le lien à garder", right: "Lui seul ouvre la réponse, une seule fois." },
      },
    },
    openSource: {
      lead: "Libre, et vérifiable.",
      soft: "Le code est public, la version en ligne aussi.",
      body: "Le code est publié sous licence MIT. Chaque version se reconstruit à l'identique\u00a0: n'importe qui peut vérifier la signature du dernier déploiement, le reconstruire et le comparer, fichier par fichier, au site en ligne. Une vérification automatique le fait chaque jour.",
      private: "Sur ce site, la création de secrets est réservée. Le code permet d'installer le vôtre, sur votre propre compte Cloudflare.",
      viewSource: "Voir le code source",
      terminal: "Vérifier la version en ligne",
      expected: "Réponse attendue\u00a0: conforme, chaque fichier a l'empreinte de la construction, et un secret s'y ouvre une fois.",
    },
    /** Le tableau court. Ses réponses sont dans src/project/comparison.ts. */
    compare: {
      lead: "D'autres services existent.",
      soft: "Comparez avant de choisir.",
      body: "Les mêmes questions pour tous, y compris celles où nous perdons.",
      /** `{date}` : le jour de la lecture. */
      caption: "C'est nous qui comparons, d'après ce que chaque service publie. Réponses lues le {date}.",
      corner: "Question",
      action: "Voir toute la comparaison",
      more: "D'autres questions, d'autres services, et la source de chaque réponse.",
      /** `{names}` : des services que la comparaison cite sans les détailler. */
      elsewhere: "À connaître aussi\u00a0: {names}.",
    },
    closing: {
      lead: "Un secret à transmettre\u00a0?",
      soft: "Le lien est prêt en quelques secondes.",
      create: "Créer un secret",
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
      create: "Créer un secret",
      request: "Demander un secret",
      createPrivate: "Créer un secret (accès réservé)",
      compare: "Les services comparés",
      sentPassword: "Où reste un mot de passe envoyé",
      trust: "Peut-on faire confiance à un tel site\u00a0?",
    },
  };
}

export type LandingMessages = ReturnType<typeof landingFr>;
