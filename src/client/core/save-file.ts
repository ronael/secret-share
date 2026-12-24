/** Où est parti le fichier : téléchargé, confié à la feuille de partage, ou nulle part (partage annulé, ou qui s'ouvre déjà). */
export type SaveOutcome = "downloaded" | "shared" | "cancelled";

/** Le temps, large, que la feuille de partage met à s'ouvrir : le navigateur lit d'abord tout le fichier. */
const SHEET_OPENS_MS = 5000;

/** Quand on a demandé une feuille qui n'a pas encore rendu sa réponse. */
let sheetAsked: number | null = null;

/**
 * Enregistre un contenu sous un nom de fichier. Sur un écran tactile qui sait partager des
 * fichiers, par la feuille de partage : elle propose « Enregistrer dans Fichiers », même dans
 * le navigateur intégré d'une application, qui ignore souvent les téléchargements. Ailleurs,
 * par le téléchargement du navigateur. Le type « octet-stream » garde le fichier fermé : il
 * n'est jamais ouvert ni interprété dans la page.
 *
 * À appeler dans le clic même, sans attente avant : la feuille exige un geste de la personne.
 */
export function saveFile(blob: Blob, name: string): Promise<SaveOutcome> {
  const file = new File([blob], name, { type: "application/octet-stream" });
  if (prefersShareSheet() && navigator.canShare({ files: [file] })) {
    // Un second appui pendant qu'elle s'ouvre : elle arrive. Passé ce temps, elle s'est perdue, comme
    // dans Safari jusqu'en 2022 : le navigateur refuse la suivante, et le fichier se télécharge.
    if (sheetAsked !== null && Date.now() - sheetAsked < SHEET_OPENS_MS) return Promise.resolve("cancelled");
    sheetAsked = Date.now();
    return navigator
      .share({ files: [file] })
      .then(
        (): SaveOutcome => "shared",
        (error: unknown): SaveOutcome => {
          if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
          download(file, name);
          return "downloaded";
        },
      )
      .finally(() => {
        sheetAsked = null;
      });
  }
  download(file, name);
  return Promise.resolve("downloaded");
}

function prefersShareSheet(): boolean {
  return typeof navigator.share === "function" && typeof navigator.canShare === "function" && window.matchMedia("(pointer: coarse)").matches;
}

function download(file: File, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  // Laisse au navigateur le temps de commencer l'enregistrement.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
