import type { Refusal } from "../ports";
import type { DoorStep } from "../store";

/** La porte du tableau de bord. « {command} » marque la place de la commande qui donne un lien de création. */
export function entranceFr() {
  return {
    heading: {
      closed: { lead: "Entrée privée.", soft: "Votre passkey est la seule clé." },
      left: { lead: "Session fermée.", soft: "Votre passkey en ouvre une nouvelle." },
      expired: { lead: "Votre session a expiré.", soft: "Votre passkey en ouvre une nouvelle." },
      creating: { lead: "Créez votre passkey.", soft: "Elle sera la seule clé de ce tableau." },
    } satisfies Record<DoorStep, { lead: string; soft: string }>,
    enter: "Entrer avec ma passkey",
    create: "Créer ma passkey",
    waiting: "En attente…",
    /** Avant de créer : où la garder, et le nom qu'elle y porte. */
    how: "Gardez-la dans votre gestionnaire de mots de passe, ou sur votre appareil, qui l'appelle parfois « clé d'identification » ou « clé d'accès ». Vous ne la créez qu'une fois.",
    /** Le nom sous lequel elle sera gardée. */
    passkeyName: "Tableau de bord",
    /** Le titre de ce qui est encore scellé : le même qu'une fois ouvert. */
    today: "Aujourd'hui",
    notCreated: "Aucune passkey n'a été créée. Recommencez quand vous voulez.",
    refusals: {
      cancelled: "Rien n'a été ouvert. Votre gestionnaire de mots de passe est-il déverrouillé ? Si la passkey est perdue, la commande {command}, dans le dossier du projet, en crée une autre.",
      unsupported: "Ce navigateur ne sait pas se servir d'une passkey. Ouvrez cette page dans une version récente de Safari, Chrome, Edge ou Firefox.",
      "no-passkey": "Ce tableau n'a pas encore de passkey. La commande {command}, dans le dossier du projet, donne le lien pour la créer.",
      "unknown-passkey": "Cette passkey n'ouvre pas ce tableau, ou ne l'ouvre plus. Essayez-en une autre, ou créez-en une avec la commande {command}, dans le dossier du projet.",
      "link-over": "Ce lien a déjà servi, ou il a expiré. La commande {command}, dans le dossier du projet, en donne un autre.",
      "not-accepted": "La réponse de la passkey n'a pas été acceptée, sans doute parce qu'elle a trop tardé. Recommencez.",
    } satisfies Record<Refusal, string>,
  };
}

export type EntranceMessages = ReturnType<typeof entranceFr>;
