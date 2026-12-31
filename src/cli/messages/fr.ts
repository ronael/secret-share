import type { Format } from "../../client/i18n/format";
import { cliConfig, projectConfig } from "../../project/config/index";
import { DEFAULT_TTL, TTL_SECONDS } from "../ttl";

/** L'aide tient dans les 80 colonnes d'un terminal : ce qu'on tape à gauche, ce que ça fait à droite. */
export const row = (typed: string, effect: string) => `  ${typed.padEnd(26)}${effect}`;

/**
 * Les textes propres au terminal, en français : la référence de l'autre langue. Ce qui parle du
 * secret lui-même (déjà ouvert, expiré, abîmé…) vient des écrans du site : voir `index.ts`.
 */
export function terminalFr(f: Format) {
  const { command, env } = cliConfig;
  const { domain, limits, name } = projectConfig;
  const durations = [...TTL_SECONDS.keys()];
  return {
    help: [
      `${name.display} envoie ou demande un mot de passe, un texte ou des fichiers,`,
      "par un lien qui ne sert qu'une fois. Tout est chiffré et déchiffré sur cet",
      "ordinateur.",
      "",
      "Envoyer",
      row(`${command} send`, "demande le texte, sans l'afficher"),
      row(`commande | ${command} send`, "envoie ce que la commande affiche"),
      row(`${command} send <fichier>…`, `envoie des fichiers, ${f.size(limits.fileMaxBytes)} en tout au plus`),
      "",
      row("-e, --expires <durée>", `${durations.slice(0, -1).join(", ")} ou ${durations.at(-1)}\u00a0; ${DEFAULT_TTL} si on ne dit rien`),
      row("-p, --passphrase", "ajoute une phrase de passe, demandée elle aussi"),
      "",
      "Ouvrir",
      row(`${command} open '<lien>'`, "affiche le texte, ou enregistre le fichier ici"),
      "",
      row("-o, --output <chemin>", "l'enregistre là\u00a0; «\u00a0-\u00a0» pour la sortie standard"),
      row("-f, --force", "remplace ce fichier s'il existe déjà"),
      "",
      "Demander un secret à quelqu'un",
      row(`${command} request`, "donne un lien à envoyer, qui permet de répondre, et"),
      row("", "un lien privé, à garder, qui ouvre la réponse"),
      row(`${command} open '<lien>'`, "ouvre la réponse, avec ce lien privé"),
      row(`${command} answer '<lien>'`, "répond à une demande, comme «\u00a0send\u00a0»"),
      "",
      row("-w, --wait", "attend la réponse et l'ouvre, avec «\u00a0request\u00a0» ou"),
      row("", "«\u00a0open\u00a0»\u00a0; -o et -f disent où l'enregistrer"),
      "",
      "Suivre un secret par son lien de suivi, une demande par son lien privé",
      row(`${command} status '<lien>'`, "dit où il en est"),
      row(`${command} erase '<lien>'`, "efface le secret, ou annule la demande"),
      "",
      row("    --site <adresse>", `crée sur un autre site que ${domain}`),
      row("-h, --help", "cette aide"),
      row("-V, --version", "la version, et le commit d'où elle vient"),
      "",
      "Ne donnez jamais un secret en argument, car il resterait dans l'historique du",
      "terminal. Un lien peut s'y mettre, entre apostrophes. Sans lien, la commande le",
      "demande ou le lit dans un tube. Pour «\u00a0answer\u00a0», le tube donne le secret.",
      "",
      "La sortie standard ne reçoit que le résultat\u00a0: le lien, le texte, ou le chemin",
      "du fichier enregistré. Avec --wait, elle est pour la réponse\u00a0: le lien à",
      "envoyer s'affiche alors sur la sortie d'erreur. «\u00a0status\u00a0» donne un mot\u00a0:",
      "    waiting    attend toujours         expired    a expiré",
      "    opened     secret ouvert           answered   demande qui a sa réponse",
      "    attempts   trop d'essais           cancelled  demande annulée",
      "    withdrawn  secret effacé           unknown    aucune trace",
      "",
      "Pour les scripts",
      row(env.passphrase, "la phrase de passe, au lieu de la demander"),
      row(env.site, "l'adresse du site, au lieu de --site"),
      "",
      "Codes de sortie",
      "    0  c'est fait                    7  phrase de passe fausse, ou absente",
      "    1  panne de l'outil              8  serveur en panne, ou sans réponse",
      "    2  commande mal écrite           9  le service a refusé",
      "    3  lien qui a déjà servi        10  fichier impossible à lire ou à écrire",
      "    4  secret ou demande expirés    11  personne n'a encore répondu",
      "    5  effacé, ou demande annulée  130  interrompu par Ctrl+C",
      "    6  lien ou contenu abîmé",
    ].join("\n"),
    seeHelp: `«\u00a0${command} --help\u00a0» donne les commandes et leurs options.`,
    unknownCommand: (names: string) => `Cette commande n'existe pas. Vous pouvez utiliser ${names}.`,
    /** `option` null : elle ne ressemble pas à une option, et n'est pas répétée. */
    unknownOption: (option: string | null) => (option === null ? "Option inconnue." : `Option inconnue ici\u00a0: ${option}.`),
    valueMissing: (option: string) => `Il manque une valeur après ${option}.`,
    noValue: (option: string) => `${option} s'emploie sans valeur.`,
    /** `most` : combien elle en prend, au plus. */
    tooMany: (most: number): string => (most === 0 ? "Cette commande ne prend pas d'argument." : "Cette commande ne prend qu'un argument."),
    badExpiry: `Cette durée n'existe pas. Choisissez parmi ${durations.join(", ")}.`,
    badSite: "Cette adresse ne convient pas. Donnez l'adresse complète du site, qui commence par https:// (http:// seulement pour localhost).",
    badSiteVariable: `L'adresse que donne la variable ${env.site} ne convient pas. Donnez l'adresse complète du site, qui commence par https:// (http:// seulement pour localhost), ou retirez la variable.`,
    expires: (timestamp: number) => `Expire ${f.deadline(timestamp)}.`,
    passphrase: {
      inArgument: `Ne donnez pas une phrase de passe en argument, car elle reste dans l'historique du terminal. Retirez-en cette ligne, puis écrivez --passphrase sans rien après, et l'outil vous la demandera. Un script peut la donner par la variable ${env.passphrase}.`,
      emptyVariable: `La variable ${env.passphrase} est vide. Donnez-lui une valeur, ou retirez-la.`,
      elsewhere: `La phrase de passe que donne la variable ${env.passphrase} ne part pas vers un site inconnu, qui pourrait la deviner. Rien n'a été ouvert. Si vous faites confiance à ce site, donnez son adresse par la variable ${env.site}.`,
      nobody: `Il faut une phrase de passe, et il n'y a pas de terminal pour la demander. Donnez-la par la variable ${env.passphrase}.`,
      choose: "Phrase de passe (vide\u00a0: une phrase tirée au hasard)\u00a0:",
      again: "La même, encore une fois\u00a0:",
      different: "Les deux ne sont pas pareilles. Recommencez.",
      suggested: (passphrase: string) => `Phrase de passe tirée au hasard\u00a0: ${passphrase}`,
      fromVariable: `Ce secret est protégé par la phrase de passe de la variable ${env.passphrase}.`,
      apart: "Donnez la phrase de passe par téléphone, et ne l'envoyez pas avec le lien.",
      ask: "Phrase de passe\u00a0:",
    },
    send: {
      ask: "Secret à envoyer (il ne s'affiche pas\u00a0; Entrée pour finir)\u00a0:",
      got: (count: number) => `Reçu\u00a0: ${f.characters(count)}.`,
      empty: "Le texte est vide, il n'y a rien à envoyer.",
      notText: "Ce n'est pas du texte.",
      asFile: "Enregistrez-le dans un fichier, et donnez son nom à la commande.",
      /** Le nom n'est pas répété : c'est peut-être le secret, et les journaux gardent ce que dit un programme. */
      noFile: (position: number, count: number) =>
        count > 1 ? `Le nom n°\u00a0${position} ne correspond à aucun fichier.` : "Aucun fichier ne porte ce nom.",
      ifSecret:
        "Si c'était le secret, ou sa phrase de passe, retirez cette ligne de l'historique du terminal, que d'autres programmes peuvent lire. Relancez ensuite la commande sans nom de fichier, et tapez le secret quand elle vous le demande. Il ne s'affichera pas.",
      ifLink: `C'est un lien. ${command} open ouvre un secret, et ${command} answer répond à une demande.`,
      folder: (path: string) => `«\u00a0${path}\u00a0» est un dossier. Faites-en d'abord une archive, ou donnez les fichiers qu'il contient.`,
      notRegular: (path: string) => `«\u00a0${path}\u00a0» n'est pas un fichier ordinaire. Envoyez plutôt son contenu par un tube.`,
      unreadable: (path: string, code: string) => `«\u00a0${path}\u00a0» ne peut pas être lu (${code}).`,
      changed: (file: string) => `«\u00a0${file}\u00a0» a changé pendant l'envoi, qui est annulé. Recommencez.`,
      progress: (fraction: number) => `Envoi\u00a0: ${f.percent(fraction)}`,
      bundled: (archive: string, bytes: number) => `Vos fichiers partent ensemble, dans «\u00a0${archive}\u00a0» (${f.size(bytes)}).`,
      link: "Lien à envoyer. Ne l'essayez pas, il ne s'ouvre qu'une fois.",
      follow: "Lien de suivi, à garder pour vous. Il dit si le secret a été ouvert, et permet de l'effacer avant.",
      linkLost: `Le secret est déposé, mais son lien n'a pas pu s'écrire. Effacez-le avec ${command} erase et ce lien de suivi, puis recommencez.`,
    },
    link: {
      ask: "Lien (il ne s'affiche pas)\u00a0:",
      missing: "Il manque le lien.",
      newer: `Ce lien vient d'une version plus récente du service. Rien n'a été ouvert. Mettez ${command} à jour, puis réessayez.`,
      insecure: "Ce lien ne commence pas par https://, et son contenu pourrait être modifié en route. Rien n'a été ouvert.",
      elsewhere: (host: string, expected: string) => `Ce lien mène à ${host}, et non à ${expected}.`,
    },
    /** Un lien d'une autre sorte que celle que prend la commande : ce que c'est, et quoi en faire. */
    wrongLink: {
      open: {
        follow: `C'est un lien de suivi, qui ne permet pas de lire le secret. Pour savoir si le secret a été ouvert, lancez ${command} status.`,
        request: `C'est le lien d'une demande. Pour y répondre, lancez ${command} answer. Si la demande est de vous, ouvrez la réponse avec votre lien privé.`,
      },
      erase: {
        secret: "C'est le lien du secret, et il ne permet pas de l'effacer. Il faut le lien de suivi, que seule a reçu la personne qui l'a envoyé.",
        request: "C'est le lien à envoyer, et il ne permet pas d'annuler la demande. Il faut le lien privé, que seule a reçu la personne qui l'a faite.",
      },
      answer: {
        secret: `C'est le lien d'un secret, pas d'une demande. Pour l'ouvrir, lancez ${command} open.`,
        follow: `C'est un lien de suivi, pas celui d'une demande. Pour savoir si le secret a été ouvert, lancez ${command} status.`,
        owner: `C'est votre lien privé. Il ouvre la réponse à votre demande, avec ${command} open. Pour qu'on vous réponde, envoyez l'autre lien.`,
      },
    },
    request: {
      link: "Lien à envoyer. Il permet de vous répondre, pas de lire la réponse.",
      privateLink: `Lien privé, à garder pour vous. Il ouvre la réponse, avec ${command} open. Si vous le perdez, personne ne pourra la lire.`,
      linkLost: `La demande est créée, mais son lien n'a pas pu s'écrire. Annulez-la avec ${command} erase et ce lien privé, puis recommencez.`,
      waiting: "En attente de la réponse. Vous pouvez arrêter avec Ctrl+C, la demande restera ouverte.",
      waitingHere: "En attente de la réponse. Vous pouvez arrêter avec Ctrl+C, qui vous donnera de quoi reprendre. Si vous fermez la fenêtre, la réponse sera perdue.",
      slower: (seconds: number) => `Le service est très demandé en ce moment. La réponse peut mettre jusqu'à ${f.duration(seconds)} à s'afficher ici. Pour regarder plus tôt, arrêtez avec Ctrl+C, puis lancez ${command} open avec votre lien privé.`,
      resume: `Pour reprendre plus tard, lancez ${command} open --wait avec les mêmes options et ce lien privé, à garder pour vous.`,
      notYet: (expiresAt: number) => `Pas encore de réponse. La demande expire ${f.deadline(expiresAt)}.`,
      answered: `Quelqu'un a répondu. Pour ouvrir la réponse, lancez ${command} open avec ce même lien.`,
      tooLate: `Quelqu'un a déjà répondu, il est trop tard pour annuler. Ouvrez la réponse avec ${command} open et ce même lien, et le serveur l'effacera ensuite.`,
      onlyWaiting: "--output et --force ne servent qu'avec --wait, qui attend la réponse pour l'enregistrer.",
    },
    answer: {
      linkFirst: "Il faut d'abord le lien de la demande, puis les fichiers s'il y en a.",
      delivered: "Votre réponse est partie. Elle est chiffrée pour la personne qui a fait cette demande.",
      unsure: "Votre réponse n'est peut-être pas arrivée. Recommencez. Si l'outil vous dit que quelqu'un a déjà répondu, c'était sans doute vous.",
    },
    open: {
      nameNeeded: "Ce secret est un texte. Rien n'a été ouvert. Après le dossier, donnez aussi le nom du fichier où l'écrire.",
      notOnScreen: "Ce secret est un fichier, qui ne s'affiche pas dans un terminal. Rien n'a été ouvert. Envoyez la sortie ailleurs, ou retirez «\u00a0--output -\u00a0».",
      taken: (path: string) => `«\u00a0${path}\u00a0» existe déjà. Rien n'a été ouvert. Ajoutez --force pour le remplacer, ou donnez un autre nom.`,
      askReplace: (path: string) => `«\u00a0${path}\u00a0» existe déjà. Le remplacer\u00a0? [o/N]`,
      noRoom: {
        missing: (path: string) => `Il n'y a pas de dossier «\u00a0${path}\u00a0». Rien n'a été ouvert.`,
        protected: (path: string) => `L'accès à «\u00a0${path}\u00a0» est refusé. Rien n'a été ouvert.`,
        foreign: (path: string) => `«\u00a0${path}\u00a0» appartient à un autre compte, qui pourrait y lire le secret. Rien n'a été ouvert. Donnez un autre nom. Si ce compte doit le lire, copiez-y ensuite ce nouveau fichier\u00a0: cat nouveau > fichier`,
        shared: (path: string) => `D'autres comptes peuvent lire «\u00a0${path}\u00a0», et le système refuse d'en changer les droits. Rien n'a été ouvert. Donnez un autre nom.`,
        full: (path: string) => `Il n'y a plus assez de place dans «\u00a0${path}\u00a0». Rien n'a été ouvert.`,
      },
      controls: "Il contient des caractères invisibles, écrits ici comme \\x1b pour qu'ils n'agissent pas sur ce terminal.",
      progress: (fraction: number) => `Réception\u00a0: ${f.percent(fraction)}`,
      saved: (bytes: number) => `Fichier enregistré (${f.size(bytes)})\u00a0:`,
      exposed: "D'autres comptes de cet ordinateur peuvent lire ce fichier, car son disque ne garde pas les droits. Déplacez-le dans votre dossier personnel, puis lancez chmod 600 sur ce fichier.",
      renamed: (original: string) => `Son nom d'origine\u00a0: «\u00a0${original}\u00a0».`,
      notSaved: (code: string) => `Impossible d'enregistrer le secret à cet endroit (${code}).`,
      notPrinted: (code: string) => `Impossible d'écrire le secret sur la sortie standard (${code}).`,
      askFolder: "Dans quel dossier l'enregistrer\u00a0?",
      kept: (path: string) => `Le secret est bien enregistré dans «\u00a0${path}\u00a0».`,
      lost: "Le secret avait déjà été ouvert, et il est perdu. Demandez à la personne de vous le renvoyer.",
      maybeLost: "Le secret a peut-être été ouvert. Si le lien ne marche plus, demandez à la personne de vous le renvoyer.",
    },
    server: {
      waiting: "Le serveur ne répond plus. La suite reprendra dès son retour (Ctrl+C pour abandonner).",
      waitingUpTo: (seconds: number) =>
        `Le serveur ne répond plus. La suite reprendra s'il revient d'ici ${f.duration(Math.ceil(seconds / 60) * 60)} (Ctrl+C pour abandonner).`,
      waitingBehind: (seconds: number) =>
        `Autre chose répond à la place du serveur, comme la page de connexion d'un Wi-Fi ou un filtre. Connectez-vous à ce Wi-Fi dans un navigateur, ou changez de réseau. La suite reprendra si le serveur répond d'ici ${f.duration(Math.ceil(seconds / 60) * 60)} (Ctrl+C pour abandonner).`,
      elsewhere: "Cette adresse renvoie vers une autre, ou demande de se connecter. Donnez l'adresse exacte de l'instance\u00a0; si la création y est réservée, passez par son site.",
      unexpected: (code: string) => `Réponse inattendue du serveur (${code}). Vérifiez l'adresse, ou mettez ${command} à jour.`,
    },
    oldNode: (version: string, needed: string) => `${command} a besoin de Node ${needed} ou plus récent. Avec Node ${version}, il peut s'arrêter en route.`,
    interrupted: "Interrompu.",
    fileProblem: (code: string) => `Un fichier ne peut pas être lu ou écrit (${code}).`,
    crashed: (detail: string) => `${command} s'est arrêté sur une erreur inattendue\u00a0: ${detail}`,
  };
}

export type TerminalMessages = ReturnType<typeof terminalFr>;
