/**
 * Le nom d'un fichier reçu, choisi par qui l'envoie. Il ne doit pouvoir écrire que dans le dossier
 * voulu, et n'y prendre la place de rien.
 */
import { diskName, splitExtension } from "../shared/disk-name";

/**
 * Un point au début cache le fichier, et certains de ces noms agissent d'eux-mêmes (« .zshrc »,
 * « .envrc ») ; un tiret le ferait passer pour une option auprès d'une autre commande, et un « + »
 * pour un ordre auprès de vim, de less ou de more. Un caractère invisible ne les en empêche pas : un
 * disque « Mac OS étendu » n'en tient aucun compte.
 */
const MISLEADING_START = /^[\s.+\p{Default_Ignorable_Code_Point}-]+/u;
/** Windows y voit un appareil et non un fichier, quelle que soit l'extension, même séparée d'une espace. */
const DEVICE = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[\d¹²³])(?= *(?:\.|$))/i;
/** Quand il ne reste rien du nom reçu. */
const FALLBACK = "secret";

/** Le même nom, sans rien qui mène ailleurs, cache le fichier ou le rende impossible à écrire. */
export function safeFileName(received: string): string {
  const name = received.replace(MISLEADING_START, "").replace(DEVICE, "_$&");
  return diskName(name === "" ? FALLBACK : name);
}

/** Un nom que tout disque accepte, à la place de celui qu'un disque refuse. Une extension ordinaire reste. */
export function plainFileName(refused: string): string {
  return FALLBACK + (/\.[a-z\d]{1,10}$/i.exec(refused)?.[0] ?? "");
}

/** Le même, quand la place est prise : « rapport (1).pdf ». */
export function numbered(name: string, count: number): string {
  if (count === 0) return name;
  const [stem, extension] = splitExtension(name);
  return `${stem} (${count})${extension}`;
}
