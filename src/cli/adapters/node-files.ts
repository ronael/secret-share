import { randomUUID } from "node:crypto";
// `openAsBlob` et `statfs` se prennent dans leur module : importées par leur nom, elles empêcheraient l'outil de démarrer
// dans un Node qui ne les a pas, donc de dire qu'il en faut un plus récent.
import fs, { constants, type Stats } from "node:fs";
import disk, { type FileHandle, open, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { isatty } from "node:tty";
import { cliConfig } from "../../project/config/index";
import type { Files, NoRoom } from "../ports";
import { systemCode } from "../system-code";
import { visibleText } from "../visible-text";

/** Aucun fichier ne porte ce nom, ou ne pourrait le porter : un secret tapé là par erreur, souvent. */
const NOTHING_THERE: ReadonlySet<string> = new Set(["ENOENT", "ENOTDIR", "ENAMETOOLONG"]);
/** Plus de place, sur le disque ou dans la part qu'en a ce compte : même un fichier vide peut être de trop. */
const FULL: ReadonlySet<string> = new Set(["ENOSPC", "EDQUOT"]);

/** Crée un fichier vide dans ce dossier, puis l'efface. Là où l'on n'a pas le droit d'effacer, il reste : on peut tout de même écrire. */
async function tryFolder(folder: string): Promise<void> {
  const trial = join(folder, `.${cliConfig.command}-${randomUUID()}`);
  await writeFile(trial, "", { flag: "wx" });
  await rm(trial).catch(() => {});
}

/** Ce fichier contient-il ce qu'il annonce ? Sous Linux, ceux de /proc se disent vides, et ceux de /sys plus gros qu'ils ne sont. */
async function tellsItsSize(file: FileHandle): Promise<boolean> {
  const { size } = await file.stat();
  const { bytesRead } = await file.read(new Uint8Array(1), 0, 1, Math.max(0, size - 1));
  return bytesRead === Math.min(1, size);
}

/** Le numéro de ce compte. Absent sous Windows, où Node ne sait ni à qui est un fichier, ni en changer les droits. */
const accountId = (): number | undefined => process.geteuid?.();

/**
 * Ce qui est là est-il à un autre compte, qui y lirait ce qu'on écrit ? Un appareil du système convient,
 * comme /dev/null. Un de ses fichiers, non : on ne pourrait pas en changer les droits.
 */
function isForeign(found: Stats): boolean {
  const me = accountId();
  return me !== undefined && found.uid !== me && (found.uid !== 0 || found.isFile());
}

/** D'autres comptes que le sien peuvent-ils lire ce fichier, ou y écrire ? */
const isShared = (found: Stats): boolean => accountId() !== undefined && found.isFile() && (found.mode & 0o077) !== 0;

/**
 * Ouvre ce fichier pour y écrire, sans rien y changer. Le système peut l'accepter, et refuser pourtant d'en changer les
 * droits, sur un partage en réseau par exemple : `makePrivate` ne le découvrirait qu'une fois le secret ouvert, donc
 * perdu. Remettre les mêmes droits le dit d'avance : faux s'il le refuse.
 */
async function tryFile(path: string): Promise<boolean> {
  const file = await open(path, constants.O_WRONLY);
  try {
    const found = await file.stat();
    if (!isShared(found)) return true;
    return await file.chmod(found.mode & 0o7777).then(
      () => true,
      () => false,
    );
  } finally {
    await file.close();
  }
}

/** Réserve à la personne ce qui était déjà là ; faux si la place a changé de main depuis qu'on l'a regardée. */
async function makePrivate(file: FileHandle): Promise<boolean> {
  const found = await file.stat();
  if (isForeign(found)) return false;
  // Un fichier garde sinon ses anciens droits, et d'autres comptes le lisaient peut-être.
  if (isShared(found)) await file.chmod(0o600);
  return true;
}

export class NodeFiles implements Files {
  async kind(path: string): Promise<"file" | "folder" | "other" | "nothing"> {
    try {
      const found = await stat(path);
      if (found.isDirectory()) return "folder";
      return found.isFile() ? "file" : "other";
    } catch (error) {
      if (NOTHING_THERE.has(systemCode(error) ?? "")) return "nothing";
      throw error;
    }
  }

  async read(path: string): Promise<File | null> {
    // `openAsBlob` accepte un fichier qu'on n'a pas le droit de lire : on ne l'apprendrait qu'en route.
    const file = await open(path);
    try {
      if (!(await tellsItsSize(file))) return null;
    } finally {
      await file.close();
    }
    return new File([await fs.openAsBlob(path)], basename(path));
  }

  async noRoom(path: string, bytes: number): Promise<NoRoom | null> {
    try {
      const found = await stat(path);
      // Un essai, et non `access`, qui peut dire oui à ce qui sera refusé : sous Windows, ou dans le bac à sable d'un agent.
      if (found.isDirectory()) await tryFolder(path);
      else if (isForeign(found)) return "foreign";
      // Un tube ne s'essaie pas : qui le lit prendrait l'essai pour la fin.
      else if (!found.isFile()) return null;
      else if (!(await tryFile(path))) return "shared";
    } catch (error) {
      const code = systemCode(error) ?? "";
      if (FULL.has(code)) return "full";
      return NOTHING_THERE.has(code) ? "missing" : "protected";
    }
    const { blocks, bavail, bsize } = await disk.statfs(path);
    // Certains disques en réseau ne savent pas dire leur taille.
    return blocks > 0 && bavail * bsize < bytes ? "full" : null;
  }

  async save(path: string, content: Blob, replace: boolean): Promise<boolean> {
    let file: FileHandle;
    try {
      // « x » refuse la place prise au moment même d'écrire, et ne suit pas un lien symbolique.
      file = await open(path, replace ? "w" : "wx", 0o600);
    } catch (error) {
      if (!replace && systemCode(error) === "EEXIST") return false;
      throw error;
    }
    // Un tube ou un périphérique ne se vide pas sur le disque, et ne s'efface surtout pas.
    const regular = (await file.stat()).isFile();
    try {
      if (replace && !(await makePrivate(file))) return false;
      // « -o /dev/stdout » désigne l'écran : ce qui s'y écrit doit s'y lire, sans agir dessus.
      await writeFile(file, isatty(file.fd) ? visibleText(await content.text()) : content.stream());
      // Le serveur efface ensuite sa copie : celle-ci doit être sur le disque, et non en mémoire.
      if (regular) await file.sync();
    } catch (error) {
      // Un fichier qui existait déjà peut porter d'autres noms, ou être au bout d'un lien : effacer celui-ci y laisserait un début de secret.
      if (regular) await (replace ? file.truncate() : rm(path, { force: true }));
      throw error;
    } finally {
      await file.close();
    }
    return true;
  }

  async exposed(path: string): Promise<boolean> {
    // Le secret est déjà enregistré : ne pas savoir répondre ne doit pas passer pour une perte.
    return stat(path).then(isShared, () => false);
  }

  typed(path: string): string {
    return path.replace(/^~(?=$|[/\\])/, () => homedir());
  }
}
