/** Où est parti le fichier : téléchargé, confié à la feuille de partage, ou nulle part (partage annulé, ou déjà en cours). */
export type SaveOutcome = "downloaded" | "shared" | "cancelled";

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
    return navigator.share({ files: [file] }).then(
      (): SaveOutcome => "shared",
      (error: unknown): SaveOutcome => {
        // Refermée, ou déjà en train de s'ouvrir : un second appui n'ajoute pas un téléchargement à la feuille.
        if (error instanceof DOMException && ["AbortError", "InvalidStateError"].includes(error.name)) return "cancelled";
        download(file, name);
        return "downloaded";
      },
    );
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
