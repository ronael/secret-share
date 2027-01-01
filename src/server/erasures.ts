/**
 * Ce que le service efface à la demande de qui le tient : un lien qu'on a signalé, sans l'ouvrir.
 *
 * La commande `erase` dépose l'identifiant, le nom d'un fichier vide, dans un dossier des données ; le
 * service l'y trouve dans la seconde, et répond en le renommant. Rien n'écoute nulle part pour cela :
 * qui peut écrire dans ce dossier pourrait déjà tout y détruire.
 */
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { isSecretId } from "../shared/protocol";
import type { SecretBox } from "../worker/index";
import { unlessMissing } from "./files";

/** Combien de temps la commande attend sa réponse. Passé ce délai, personne ne la lira plus. */
export const WAIT_MS = 10_000;

/**
 * Ce qui s'est passé : un secret ou une demande effacés à l'instant, un secret déjà ouvert, plus rien
 * à ce lien, ou jamais rien.
 */
const OUTCOMES = ["secret", "request", "opened", "gone", "unknown"] as const;
export type Outcome = (typeof OUTCOMES)[number];

type Erasure = Awaited<ReturnType<SecretBox["neutralize"]>>;

function outcomeOf({ erased, reason }: Erasure): Outcome {
  if (erased) return reason === "cancelled" ? "request" : "secret";
  if (reason === "opened") return "opened";
  return reason === null ? "unknown" : "gone";
}

/** Le dossier où se déposent les identifiants. */
export const erasuresIn = (data: string) => join(data, "erase");

export const prepareErasures = (data: string) => mkdir(erasuresIn(data), { recursive: true });

/** Ce que dit le nom d'un fichier de ce dossier : l'identifiant, et la réponse si elle y est déjà. Null s'il n'est pas à nous. */
export function readErasure(name: string): { readonly id: string; readonly outcome: Outcome | null } | null {
  const [id = "", ...rest] = name.split(".");
  const outcome = OUTCOMES.find((known) => known === rest.join(".")) ?? null;
  return isSecretId(id) && (rest.length === 0 || outcome !== null) ? { id, outcome } : null;
}

/** Efface ce qu'on a demandé, et répond. Une réponse que personne ne lira s'efface aussi, et l'identifiant avec elle. */
export async function answerErasures(data: string, neutralize: (id: string) => Promise<Erasure>): Promise<void> {
  const folder = erasuresIn(data);
  for (const name of await readdir(folder)) {
    const found = readErasure(name);
    if (found === null) continue;
    const answered = found.outcome === null ? `${found.id}.${outcomeOf(await neutralize(found.id))}` : name;
    const path = join(folder, name);
    const asked = await unlessMissing(stat(path));
    if (asked === null) continue;
    if (asked.mtimeMs < Date.now() - WAIT_MS) await rm(path, { force: true });
    else if (answered !== name) await rename(path, join(folder, answered));
  }
}
