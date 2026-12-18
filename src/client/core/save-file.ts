/**
 * Enregistre un contenu sous un nom de fichier, par le téléchargement du
 * navigateur. Le type « octet-stream » force l'enregistrement : le fichier
 * n'est jamais ouvert ni interprété dans la page.
 */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }));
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
