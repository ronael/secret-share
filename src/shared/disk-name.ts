/**
 * Le nom d'un fichier reçu, tel qu'un disque le gardera. Qui l'envoie le choisit, et chaque navigateur
 * arrange à sa façon celui qu'un disque refuserait : ce qu'il enregistre ne serait plus ce que la page
 * a jugé et montré. Il reçoit donc ici sa forme définitive, avant tout le reste.
 */

/** Les séparateurs de dossiers, et ce que Windows refuse dans un nom. */
const FORBIDDEN = /[/\\:*?"<>|]/g;
/** La plupart des disques s'arrêtent à 255 octets : il reste de quoi numéroter. */
const MAX_BYTES = 240;

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/** Le nom en deux : « rapport » et « .pdf », « archive » et « .tar.gz ». */
export function splitExtension(name: string): [stem: string, extension: string] {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return [name, ""];
  const stem = name.slice(0, dot);
  const double = stem.length > 4 && stem.toLowerCase().endsWith(".tar");
  const cut = double ? dot - 4 : dot;
  return [name.slice(0, cut), name.slice(cut)];
}

function shortened(name: string): string {
  const [stem, extension] = splitExtension(name);
  // Une extension démesurée n'en est pas une : on coupe alors le nom entier, sans laisser de point
  // où la coupe en ferait apparaître une autre (« ….commandxxx », coupé à « .command »).
  const [head, tail] = byteLength(extension) < MAX_BYTES / 2 ? [stem, extension] : [name.replaceAll(".", "_"), ""];
  // Aucun caractère ne fait moins d'un octet : le reste d'un nom démesuré n'est même pas regardé.
  const characters = Array.from(head).slice(0, MAX_BYTES);
  while (byteLength(characters.join("")) + byteLength(tail) > MAX_BYTES) characters.pop();
  return characters.join("") + tail;
}

/** Le même nom, sans rien qu'un disque ou un navigateur changerait ensuite. */
export function diskName(received: string): string {
  // Aucun disque ne sait écrire la moitié d'un caractère : certains navigateurs s'arrêtent là.
  return shortened(received.replace(/\p{Surrogate}/gu, "\ufffd").replace(FORBIDDEN, "_"));
}
