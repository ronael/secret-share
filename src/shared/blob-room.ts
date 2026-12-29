/**
 * La place qu'un navigateur donne aux Blobs, où la page garde un fichier déchiffré en attendant qu'on l'enregistre.
 * Chrome met les gros sur le disque ; mais en navigation privée il n'y écrit rien, et sur Android il ne leur laisse
 * alors, à tous, qu'un centième de la mémoire : 40 Mo sur un téléphone de 4 Go. Au-delà, un Blob se crée sans erreur,
 * et rien ne s'y relit. Sans le vérifier, la page dirait prêt un fichier perdu, et le serveur effacerait sa copie.
 */

/** L'appareil n'a pas la place de garder ce qu'on vient de déchiffrer. Le contenu, lui, est intact. */
export class NoRoomError extends Error {
  constructor() {
    super("Pas la place de garder le fichier déchiffré");
    this.name = "NoRoomError";
  }
}

/** Un essai répète le même morceau : il n'occupe pas en plus la mémoire de la page. */
const PIECE_BYTES = 8 * 1024 * 1024;

/**
 * 16 Gio : Chrome les refuse, mais seulement après avoir trié toute sa mémoire (vérifié sur les versions 113 et 159).
 * Bien plus, et il refuserait sans trier. Safari et Firefox les accordent sans rien occuper.
 */
const IMPOSSIBLE_BYTES = 2 ** 34;

const nextTask = () => new Promise((resolve) => setTimeout(resolve));

/** Le dernier octet suffit : un Blob se garde en entier, ou pas du tout. */
const readsBack = (blob: Blob): Promise<boolean> =>
  blob
    .slice(-1)
    .arrayBuffer()
    .then(
      () => true,
      () => false,
    );

/**
 * Fait rendre la place des Blobs dont plus rien ne se sert. Le navigateur ne la reprend qu'en triant sa mémoire, et ne
 * le fait ni après dix secondes d'attente, ni après cent mégaoctets jetés (mesuré sur Chrome pour Android). Lui
 * demander une quantité impossible l'y oblige, en quelques millisecondes.
 */
async function freeBlobs(): Promise<void> {
  // Ce qu'on vient de lire reste tenu jusqu'à la fin de la tâche en cours.
  await nextTask();
  const askImpossible = async () => new ArrayBuffer(IMPOSSIBLE_BYTES);
  await askImpossible().catch(() => undefined);
  await nextTask();
}

/** Range des octets dans un Blob, et s'assure qu'ils s'y relisent. */
export async function keepInBlob(parts: Uint8Array<ArrayBuffer>[]): Promise<Blob> {
  const blob = new Blob(parts);
  if (await readsBack(blob)) return blob;
  // L'essai d'avant l'ouverture, ou un secret ouvert plus tôt, occupe peut-être encore la place.
  await freeBlobs();
  const retried = new Blob(parts);
  if (await readsBack(retried)) return retried;
  throw new NoRoomError();
}

/**
 * Un fichier de cette taille tiendrait-il ? À savoir avant d'ouvrir un secret, qui ne s'ouvre qu'une fois. L'essai
 * occupe la place qu'il mesure : si elle manque ensuite au vrai fichier, `keepInBlob` la fait rendre.
 */
export async function hasRoomFor(bytes: number): Promise<boolean> {
  try {
    const piece = new Uint8Array(PIECE_BYTES);
    await keepInBlob(Array.from({ length: Math.ceil(bytes / PIECE_BYTES) }, (_, index) => piece.subarray(0, bytes - index * PIECE_BYTES)));
    return true;
  } catch {
    return false;
  }
}
