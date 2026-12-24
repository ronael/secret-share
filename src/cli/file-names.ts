/**
 * Le nom d'un fichier reçu, choisi par qui l'envoie. Il ne doit pouvoir écrire que dans le dossier
 * voulu, et n'y prendre la place de rien.
 */

/** Les séparateurs de dossiers, et ce que Windows refuse dans un nom. */
const FORBIDDEN = /[/\\:*?"<>|]/g;
/**
 * Un point au début cache le fichier, et certains de ces noms agissent d'eux-mêmes (« .zshrc »,
 * « .envrc ») ; un tiret le ferait passer pour une option auprès d'une autre commande, et un « + »
 * pour un ordre auprès de vim, de less ou de more. Un caractère invisible ne les en empêche pas : un
 * disque « Mac OS étendu » n'en tient aucun compte.
 */
const MISLEADING_START = /^[\s.+\p{Default_Ignorable_Code_Point}-]+/u;
/** Windows y voit un appareil et non un fichier, quelle que soit l'extension, même séparée d'une espace. */
const DEVICE = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[\d¹²³])(?= *(?:\.|$))/i;
/** La plupart des disques s'arrêtent à 255 octets : il reste de quoi numéroter. */
const MAX_BYTES = 240;
/** Quand il ne reste rien du nom reçu. */
const FALLBACK = "secret";

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/** Le nom en deux : « rapport » et « .pdf », « archive » et « .tar.gz ». */
function split(name: string): [stem: string, extension: string] {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return [name, ""];
  const stem = name.slice(0, dot);
  const double = stem.length > 4 && stem.toLowerCase().endsWith(".tar");
  const cut = double ? dot - 4 : dot;
  return [name.slice(0, cut), name.slice(cut)];
}

function shortened(name: string): string {
  const [stem, extension] = split(name);
  // Une extension démesurée n'en est pas une : on coupe alors le nom entier, sans laisser de point
  // où la coupe en ferait apparaître une autre (« ….commandxxx », coupé à « .command »).
  const [head, tail] = byteLength(extension) < MAX_BYTES / 2 ? [stem, extension] : [name.replaceAll(".", "_"), ""];
  const characters = Array.from(head);
  while (byteLength(characters.join("")) + byteLength(tail) > MAX_BYTES) characters.pop();
  return characters.join("") + tail;
}

/** Le même nom, sans rien qui mène ailleurs, cache le fichier ou le rende impossible à écrire. */
export function safeFileName(received: string): string {
  const name = received.replace(FORBIDDEN, "_").replace(MISLEADING_START, "").replace(DEVICE, "_$&");
  return shortened(name === "" ? FALLBACK : name);
}

/** Un nom que tout disque accepte, à la place de celui qu'un disque refuse. Une extension ordinaire reste. */
export function plainFileName(refused: string): string {
  return FALLBACK + (/\.[a-z\d]{1,10}$/i.exec(refused)?.[0] ?? "");
}

/** Le même, quand la place est prise : « rapport (1).pdf ». */
export function numbered(name: string, count: number): string {
  if (count === 0) return name;
  const [stem, extension] = split(name);
  return `${stem} (${count})${extension}`;
}
