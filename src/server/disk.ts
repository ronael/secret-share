/** La place qui reste sur le disque : tout visiteur peut y déposer, et un disque plein arrêterait bien plus que ce service. */
import { statfs } from "node:fs/promises";
import { DailyBudget } from "../worker/index";
import { say } from "./language";
import { tell } from "./log";

/** Sous ce reste, plus rien ne se dépose. C'est aussi de quoi assembler les gros fichiers déjà arrivés, et écrire dans la base. */
const SPARE_BYTES = 1_000_000_000;

/** Les octets libres là où est ce dossier ; sans limite si son disque ne dit pas sa taille, comme certains dossiers réseau. */
export async function freeBytesIn(folder: string): Promise<number> {
  const { blocks, bavail, bsize } = await statfs(folder);
  return blocks === 0 ? Number.POSITIVE_INFINITY : bavail * bsize;
}

/**
 * Le compteur du jour du Worker, qui se dit plein aussi quand le disque l'est presque. Chaque dépôt passe
 * déjà par lui, et les pages savent l'expliquer ; ouvrir, suivre et effacer n'en dépendent pas.
 */
export function budgetWithin(freeBytes: () => Promise<number>) {
  let full = false;
  async function isFull(): Promise<boolean> {
    const before = full;
    full = (await freeBytes()) < SPARE_BYTES;
    if (full && !before) {
      tell(say("Il reste moins de 1\u00a0Go sur le disque\u00a0: le service refuse les envois, et rend encore ce qu'il garde.", "Less than 1 GB is left on the disk: the service refuses anything new, and still gives back what it holds."));
    }
    return full;
  }
  return class extends DailyBudget {
    override async reserve(...asked: Parameters<DailyBudget["reserve"]>) {
      return (await isFull()) ? "daily-limit" : super.reserve(...asked);
    }

    override async reserveRequest(...asked: Parameters<DailyBudget["reserveRequest"]>) {
      return (await isFull()) ? "daily-limit" : super.reserveRequest(...asked);
    }

    override async receive(...asked: Parameters<DailyBudget["receive"]>) {
      return (await isFull()) ? "daily-limit" : super.receive(...asked);
    }

    override async serviceState(...asked: Parameters<DailyBudget["serviceState"]>) {
      return (await isFull()) ? "full" : super.serviceState(...asked);
    }
  };
}
