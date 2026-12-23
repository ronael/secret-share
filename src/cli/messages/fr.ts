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
      `${name.display} dans le terminal\u00a0: un mot de passe, un texte ou des fichiers,`,
      "envoyés par un lien qui ne s'ouvre qu'une fois. Tout est chiffré et déchiffré",
      "sur cet ordinateur.",
      "",
      "Envoyer",
      row(`${command} send`, "demande le texte, sans l'afficher"),
      row(`commande | ${command} send`, "envoie ce que la commande affiche"),
      row(`${command} send <fichier>…`, `envoie des fichiers, ${f.size(limits.fileMaxBytes)} en tout au plus`),
      "",
      row("-e, --expires <durée>", `${durations.slice(0, -1).join(", ")} ou ${durations.at(-1)}\u00a0; ${DEFAULT_TTL} si on ne dit rien`),
      row("-p, --passphrase", "ajoute une phrase de passe, demandée elle aussi"),
      row("    --site <adresse>", `une autre instance que ${domain}`),
      "",
      "Ouvrir",
      row(`${command} open '<lien>'`, "affiche le texte, ou enregistre le fichier ici"),
      "",
      row("-o, --output <chemin>", "l'enregistre là\u00a0; «\u00a0-\u00a0» pour la sortie standard"),
      row("-f, --force", "remplace ce fichier s'il existe déjà"),
      "",
      "Suivre un secret, avec le lien de suivi que donne «\u00a0send\u00a0»",
      row(`${command} status '<lien>'`, "dit s'il a été ouvert"),
      row(`${command} erase '<lien>'`, "l'efface, si personne ne l'a ouvert"),
      "",
      row("-h, --help", "cette aide"),
      row("-V, --version", "la version, et le commit d'où elle vient"),
      "",
      "Ne donnez jamais un secret en argument\u00a0: il resterait dans l'historique du",
      "terminal. Un lien, si, entre apostrophes\u00a0; sans lui, la commande le demande,",
      "ou le lit dans un tube.",
      "",
      "La sortie standard ne reçoit que le résultat\u00a0: le lien, le texte, le chemin du",
      "fichier enregistré, ou pour «\u00a0status\u00a0» un mot parmi waiting, opened, expired,",
      "attempts (trop d'essais), withdrawn (repris) et unknown.",
      "",
      "Pour les scripts",
      row(env.passphrase, "la phrase de passe, au lieu de la demander"),
      row(env.site, "l'adresse de l'instance, au lieu de --site"),
      "",
      "Codes de sortie",
      "    0  c'est fait                    6  lien ou contenu abîmé, lien inconnu",
      "    1  panne de l'outil              7  phrase de passe fausse, ou absente",
      "    2  commande mal écrite           8  le serveur ne répond pas",
      "    3  secret déjà ouvert            9  le service a refusé",
      "    4  secret expiré                10  fichier impossible à lire ou à écrire",
      "    5  secret effacé sans être lu  130  interrompu par Ctrl+C",
    ].join("\n"),
    seeHelp: `«\u00a0${command} --help\u00a0» donne les commandes et leurs options.`,
    unknownCommand: (names: string) => `Commande inconnue. Il y a\u00a0: ${names}.`,
    /** `option` null : elle ne ressemble pas à une option, et n'est pas répétée. */
    unknownOption: (option: string | null) => (option === null ? "Option inconnue." : `Option inconnue ici\u00a0: ${option}.`),
    valueMissing: (option: string) => `Il manque une valeur après ${option}.`,
    noValue: (option: string) => `${option} s'emploie sans valeur.`,
    tooMany: "Trop d'arguments\u00a0: cette commande n'en prend qu'un.",
    badExpiry: `Durée inconnue. Il y a\u00a0: ${durations.join(", ")}.`,
    badSite: "Cette adresse d'instance ne convient pas. Il en faut une entière, en https:// (http:// seulement pour localhost).",
    expires: (timestamp: number) => `Expire ${f.deadline(timestamp)}.`,
    passphrase: {
      inArgument: `Une phrase de passe ne se donne pas en argument\u00a0: elle reste dans l'historique du terminal. Retirez-en cette ligne, puis écrivez --passphrase seul\u00a0: elle vous sera demandée. Un script la donne par la variable ${env.passphrase}.`,
      emptyVariable: `La variable ${env.passphrase} est vide. Donnez-lui une valeur, ou retirez-la.`,
      nobody: `Il faut une phrase de passe, et il n'y a pas de terminal pour la demander. Donnez-la par la variable ${env.passphrase}.`,
      choose: "Phrase de passe (vide\u00a0: une phrase tirée au hasard)\u00a0:",
      again: "La même, encore une fois\u00a0:",
      different: "Les deux ne sont pas pareilles. Recommencez.",
      suggested: (passphrase: string) => `Phrase de passe tirée au hasard\u00a0: ${passphrase}`,
      apart: "Donnez la phrase de passe autrement que par le lien\u00a0: de vive voix, par exemple.",
      ask: "Phrase de passe\u00a0:",
    },
    send: {
      ask: "Secret à envoyer (il ne s'affiche pas\u00a0; Entrée pour finir)\u00a0:",
      got: (count: number) => `Reçu\u00a0: ${f.characters(count)}.`,
      empty: "Il n'y a rien à envoyer\u00a0: le texte est vide.",
      notText: "Ce n'est pas du texte.",
      asFile: "Enregistrez-le dans un fichier, et donnez son nom à la commande.",
      /** Le nom n'est pas répété : c'est peut-être le secret, et les journaux gardent ce que dit un programme. */
      noFile: (position: number, count: number) =>
        count > 1 ? `Le nom n°\u00a0${position} ne correspond à aucun fichier.` : "Aucun fichier ne porte ce nom.",
      ifSecret:
        "Si c'était le secret, ou sa phrase de passe, retirez cette ligne de l'historique du terminal, que d'autres programmes peuvent lire. Puis relancez la commande sans nom de fichier\u00a0: le secret vous sera demandé, sans s'afficher.",
      folder: (path: string) => `«\u00a0${path}\u00a0» est un dossier. Faites-en d'abord une archive, ou donnez les fichiers qu'il contient.`,
      notRegular: (path: string) => `«\u00a0${path}\u00a0» n'est pas un fichier ordinaire. Envoyez plutôt son contenu par un tube.`,
      changed: (file: string) => `«\u00a0${file}\u00a0» a changé pendant l'envoi, qui est annulé. Recommencez.`,
      progress: (fraction: number) => `Envoi\u00a0: ${f.percent(fraction)}`,
      bundled: (archive: string, bytes: number) => `Vos fichiers partent ensemble, dans «\u00a0${archive}\u00a0» (${f.size(bytes)}).`,
      link: "Lien à envoyer. Il ne s'ouvre qu'une fois\u00a0: ne l'essayez pas.",
      follow: "Lien de suivi, à garder pour vous. Il dit si le secret a été ouvert, et permet de l'effacer avant.",
    },
    link: {
      ask: "Lien (il ne s'affiche pas)\u00a0:",
      missing: "Il manque le lien.",
      newer: `Ce lien vient d'une version plus récente du service. Rien n'a été ouvert\u00a0: mettez ${command} à jour, puis réessayez.`,
      insecure: "Ce lien ne commence pas par https://\u00a0: ce qu'on y lit pourrait être modifié en route. Rien n'a été ouvert.",
      elsewhere: (host: string, expected: string) => `Ce lien mène à ${host}, et non à ${expected}.`,
      onlyFollows: `C'est un lien de suivi\u00a0: il ne permet pas de lire le secret. Pour savoir s'il a été ouvert\u00a0: ${command} status`,
      onlyOpens: "C'est le lien du secret\u00a0: il l'ouvre, il ne l'efface pas. Il faut le lien de suivi, que seule a reçu la personne qui l'a envoyé.",
    },
    open: {
      nameNeeded: "Ce secret est un texte. Rien n'a été ouvert\u00a0: donnez aussi le nom du fichier où l'écrire, pas seulement son dossier.",
      notOnScreen: "Ce secret est un fichier, qui ne s'affiche pas dans un terminal. Rien n'a été ouvert\u00a0: envoyez la sortie ailleurs, ou retirez «\u00a0--output -\u00a0».",
      taken: (path: string) => `«\u00a0${path}\u00a0» existe déjà. Rien n'a été ouvert\u00a0: ajoutez --force pour le remplacer, ou donnez un autre nom.`,
      askReplace: (path: string) => `«\u00a0${path}\u00a0» existe déjà. Le remplacer\u00a0? [o/N]`,
      noRoom: {
        missing: (path: string) => `Il n'y a pas de dossier «\u00a0${path}\u00a0». Rien n'a été ouvert.`,
        protected: (path: string) => `L'accès à «\u00a0${path}\u00a0» est refusé. Rien n'a été ouvert.`,
        full: (path: string) => `Il n'y a plus assez de place dans «\u00a0${path}\u00a0». Rien n'a été ouvert.`,
      },
      controls: "Il contient des caractères invisibles, écrits ici comme \\x1b pour qu'ils n'agissent pas sur ce terminal.",
      progress: (fraction: number) => `Réception\u00a0: ${f.percent(fraction)}`,
      saved: (bytes: number) => `Fichier enregistré (${f.size(bytes)})\u00a0:`,
      renamed: (original: string) => `Son nom d'origine\u00a0: «\u00a0${original}\u00a0».`,
      notSaved: (code: string) => `Impossible d'enregistrer le secret à cet endroit (${code}).`,
      askFolder: "Dans quel dossier l'enregistrer\u00a0?",
      lost: "Le secret était déjà ouvert\u00a0: il est perdu. Demandez un nouveau lien à la personne qui vous l'a envoyé.",
      maybeLost: "Le secret a pu être ouvert\u00a0: si le lien ne marche plus, demandez-en un nouveau à la personne qui vous l'a envoyé.",
    },
    server: {
      waiting: "Le serveur ne répond plus. La suite reprendra dès son retour (Ctrl+C pour abandonner).",
      elsewhere: "Cette adresse renvoie vers une autre, ou demande de se connecter. Donnez l'adresse exacte de l'instance\u00a0; si la création y est réservée, passez par son site.",
      unexpected: (code: string) => `Réponse inattendue du serveur (${code}). Vérifiez l'adresse, ou mettez ${command} à jour.`,
    },
    oldNode: (version: string, needed: string) => `${command} demande Node ${needed} ou plus récent\u00a0: avec Node ${version}, il peut s'arrêter en route.`,
    interrupted: "Interrompu.",
    fileProblem: (code: string) => `Un fichier ne peut pas être lu ou écrit (${code}).`,
    crashed: (detail: string) => `${command} s'est arrêté sur une erreur inattendue\u00a0: ${detail}`,
  };
}

export type TerminalMessages = ReturnType<typeof terminalFr>;
