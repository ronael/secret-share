/**
 * Un HEIC ou un AVIF : des boîtes, parfois rangées les unes dans les autres. L'une d'elles, « meta », tient le
 * répertoire de tout ce que contient le fichier, images comprises, et l'adresse de chaque élément. Rien ne peut
 * donc bouger : ce qui n'est pas une image est effacé sur place.
 * Spécifications : ISO/IEC 14496-12 (les boîtes) et 23008-12 (les images). Noms : https://mp4ra.org.
 */
import type { Bytes } from "../../../../crypto";
import { type Measures, measuresOnly, readExif } from "./exif";
import { HiddenPartError, lettersOf, type PhotoFile, UnreadablePhotoError, WINDOW_BYTES } from "./photo-file";
import { cleanedProfile } from "./profile";
import { type Clue, cluesInText, type Piece, rewritten, sameBytes, type Stripped } from "./stripped";

const names = (list: string): ReadonlySet<string> => new Set(list.split(" "));

/** Ce qui fait d'un fichier de cette famille une photo, et pas une vidéo. */
const PHOTO_BRANDS = names("mif1 mif2 msf1 heic heix heim heis avif avis");

/** Dans « meta » : ce qui décrit les images. Toute autre boîte est effacée. */
const DIRECTORY = names("hdlr dinf pitm iinf iloc iref iprp ipro idat grpl");
/** Dans « iprp » : les propriétés des images, et de quelle image est chacune. */
const PROPERTIES = names("ipco ipma");
/** « dinf » dit où sont les données : dans ce fichier, sans autre adresse. */
const IN_THIS_FILE = Uint8Array.from([0, 0, 0, 28, 0x64, 0x72, 0x65, 0x66, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 12, 0x75, 0x72, 0x6c, 0x20, 0, 0, 0, 1]);

/** Les éléments qui sont une image, ou de quoi en composer une. Pas « jpeg » : il aurait ses propres notes, qu'on laisserait partir. */
const IMAGES = names("hvc1 av01 avc1 evc1 vvc1 lhv1 hvt1 j2k1 jxs1 jai0 unci mski grid iovl iden tmap sato cfen");
/** Ceux qui n'en sont pas : notes de l'appareil, textes, zones, légendes. Un nom inconnu, lui, arrête tout. */
const NOTES = new Set(["Exif", "mime", "uri ", "rgan", "it35", "auvd", "auxi", "mint", "nnr1"]);

/** Ce qu'il faut savoir d'une image pour la dessiner. */
const DRAWING = new Set(
  [
    "hvcC av1C avcC evcC vvcC lhvC jpgC j2kH jxsH jaih uncC cmpd cpal cpat clev mskC auxC iaux", // comment la décoder
    "ispe pixi pasp clap irot imir iscl rloc rref ovly lsel tols oinf a1op a1lx subs brnd", // sa taille, son sens, ses morceaux
    "colr cloc mdcv clli cclv amve reve ndwt", // ses couleurs et sa lumière
    "stvi fpac disi dadj ilcp cexg stag cmin cmex pano covi fovi fvsi iivo prfr rotn rwpk", // en relief, ou tout autour de soi
    "fade wipe zoom splt stpe ssld", // en diaporama
  ].flatMap((list) => list.split(" ")),
);
/** Ce qui la décrit à quelqu'un : dates, légendes, réglages de prise de vue, position sur une carte, notes d'un fabricant. Et ce qui traîne dans une place libre. */
const PERSONAL = names("crtt mdft udes altt taic itai mcrs mtxf tiep aebr afbr dobr fobr wbbr uuid free skip");
/** Devant ce qu'on y efface, un numéro de version de quatre octets ; sauf dans celles-ci, où tout s'efface. */
const UNVERSIONED = names("uuid free skip");
/** Les couleurs, quand elles sont données par un profil ; il suit ces quatre lettres. */
const PROFILES = names("prof rICC");
/** Où commence, dans « hdlr », le nom de l'application qui a écrit le répertoire. */
const WRITER_AT = 24;
/** Un encodeur arrondit la taille d'une image à celle de ses blocs, et cache l'arrondi ; certains la complètent d'abord jusqu'à 64 points. */
const ROUNDING = 16;
const SMALLEST = 64;

/** Derrière le nom de ceux-ci, un autre texte dit de quel genre ils sont. */
const TYPED = new Set(["mime", "uri "]);

/** Le nom que porte une place libre, que tous les lecteurs sautent. */
const FREE = new TextEncoder().encode("free");
/**
 * À la place des notes de l'appareil, d'autres, qui ne disent que la taille d'impression s'il y en a une : des lecteurs
 * refusent la photo si elles sont mal formées. Le sens de l'image est ici une de ses propriétés, que tous suivent.
 */
const newNotes = (density: Measures["density"]): Bytes => Uint8Array.from([0, 0, 0, 0, ...measuresOnly({ orientation: 1, density, adobeRgb: false })]);

/** Le répertoire d'une photo tient en quelques milliers d'octets ; au-delà de ceci, ce n'en est pas un. */
const DIRECTORY_MAX_BYTES = 8 * 1024 * 1024;

interface Range {
  readonly from: number;
  readonly to: number;
}

/** Des octets d'un élément, par son numéro. `inside` : rangés avec le répertoire, et non plus loin dans le fichier. */
interface Place extends Range {
  readonly item: number;
  readonly inside: boolean;
}

interface Box extends Range {
  readonly type: string;
  /** Où commence son contenu. */
  readonly body: number;
}

/** Un élément qui n'est pas une image : ce qu'il dit, et ce qu'on écrit à sa place, devant des zéros. */
interface Note extends Place {
  readonly clues: readonly Clue[];
  readonly left: Bytes;
}

/** Ce qu'on trouve à un même endroit : les images, qu'on garde, et les notes, dont on garde la place. */
interface Shelf {
  readonly images: readonly Range[];
  readonly notes: readonly Note[];
}

/** La boîte qui commence en `from`, d'après ses premiers octets. */
function boxFrom(head: Bytes, from: number, limit: number): Box {
  const view = new DataView(head.buffer, head.byteOffset, head.length);
  const short = view.getUint32(0);
  // 1 : la vraie longueur suit, sur huit octets. 0 : jusqu'au bout.
  const headBytes = short === 1 ? 16 : 8;
  const length = short === 1 ? Number(view.getBigUint64(8)) : short || limit - from;
  if (length < headBytes || from + length > limit) throw new UnreadablePhotoError();
  return { type: lettersOf(head.subarray(4, 8)), from, body: from + headBytes, to: from + length };
}

async function outerBoxes(photo: PhotoFile): Promise<Box[]> {
  const boxes: Box[] = [];
  // Moins de huit octets ne font pas une boîte : ce sont des restes, que les lecteurs ignorent.
  for (let at = 0; at + 8 <= photo.size; at = boxes.at(-1)?.to ?? photo.size) {
    boxes.push(boxFrom(await photo.bytes(at, Math.min(16, photo.size - at)), at, photo.size));
  }
  return boxes;
}

/** Le répertoire, lu en mémoire ; les adresses y comptent depuis son début. */
class Directory {
  private readonly view: DataView;
  private readonly boxes: ReadonlyMap<string, Box>;

  constructor(readonly bytes: Bytes) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const own = boxFrom(bytes, 0, bytes.length);
    const useful = this.boxesIn(own.body + 4, own.to).filter(({ type }) => DIRECTORY.has(type));
    this.boxes = new Map(useful.map((box) => [box.type, box]));
    // En double, on ne saurait pas laquelle les lecteurs suivent.
    if (this.boxes.size !== useful.length) throw new UnreadablePhotoError();
  }

  private boxesIn(from: number, to: number): Box[] {
    const boxes: Box[] = [];
    for (let at = from; at < to; at = boxes.at(-1)?.to ?? to) boxes.push(boxFrom(this.bytes.subarray(at, to), at, to));
    return boxes;
  }

  private box(type: string): Box {
    const box = this.boxes.get(type);
    if (box === undefined) throw new UnreadablePhotoError();
    return box;
  }

  /** Lit des nombres à la suite. */
  private numbersFrom(start: number): (bytes: number) => number {
    let at = start;
    return (bytes) => {
      const here = at;
      at += bytes;
      if (bytes === 0) return 0;
      if (bytes === 1) return this.view.getUint8(here);
      if (bytes === 2) return this.view.getUint16(here);
      if (bytes === 4) return this.view.getUint32(here);
      if (bytes === 8) return Number(this.view.getBigUint64(here));
      throw new UnreadablePhotoError();
    };
  }

  /** La place des éléments rangés avec le répertoire lui-même, s'il y en a. */
  get inside(): readonly Range[] {
    const box = this.boxes.get("idat");
    return box === undefined ? [] : [{ from: box.body, to: box.to }];
  }

  /** Le numéro de l'image à montrer. */
  get primary(): number {
    const { body } = this.box("pitm");
    return this.numbersFrom(body + 4)(this.bytes[body] === 0 ? 2 : 4);
  }

  /** Où finit le texte qui commence là : à son zéro, ou avec sa boîte. */
  private endOfText(from: number, limit: number): number {
    const end = this.bytes.indexOf(0, from);
    return end < 0 ? limit : Math.min(end, limit);
  }

  /** Le numéro et le genre de chaque élément, où se trouve le nom qu'on lui a donné, et ce qui traîne derrière. */
  elements(): { readonly id: number; readonly type: string; readonly name: Range; readonly rest: Range }[] {
    const { body, to } = this.box("iinf");
    return this.boxesIn(body + (this.bytes[body] === 0 ? 6 : 8), to).map((entry) => {
      const version = this.bytes[entry.body] ?? 0;
      const read = this.numbersFrom(entry.body + 4);
      const id = read(version === 2 ? 2 : 4);
      // Avant la version 2, une entrée ne dit pas son genre ; protégée, son contenu est chiffré.
      if (version < 2 || read(2) !== 0) throw new UnreadablePhotoError();
      const from = entry.body + (version === 2 ? 12 : 14);
      const type = lettersOf(this.bytes.subarray(from - 4, from));
      const named = this.endOfText(from, entry.to);
      return { id, type, name: { from, to: named }, rest: { from: TYPED.has(type) ? this.endOfText(named + 1, entry.to) : named, to: entry.to } };
    });
  }

  /** Où sont les octets de chaque élément, par morceaux : dans le fichier, ou avec le répertoire. */
  *places(): Generator<Place> {
    const { body } = this.box("iloc");
    const own = this.inside[0]?.from ?? this.bytes.length;
    const version = this.bytes[body] ?? 0;
    const read = this.numbersFrom(body + 4);
    const sizes = read(2);
    const idBytes = version < 2 ? 2 : 4;
    for (let items = read(idBytes); items > 0; items--) {
      const item = read(idBytes);
      const method = version === 0 ? 0 : read(2) & 0xf;
      // Dans un autre fichier, ou dans un autre élément : on ne suit pas.
      if (method > 1 || read(2) !== 0) throw new UnreadablePhotoError();
      const base = read((sizes >>> 4) & 0xf);
      for (let extents = read(2); extents > 0; extents--) {
        read(version === 0 ? 0 : sizes & 0xf);
        const from = (method === 1 ? own : 0) + base + read(sizes >>> 12);
        yield { item, inside: method === 1, from, to: from + read((sizes >>> 8) & 0xf) };
      }
    }
  }

  /** Les propriétés des images, à la suite ; ailleurs, chacune a pour nom son rang. */
  private get properties(): readonly Box[] {
    const { body, to } = this.box("iprp");
    return this.boxesIn(body, to).filter(({ type }) => type === "ipco").flatMap((list) => this.boxesIn(list.body, list.to));
  }

  /** Celles de chaque image. */
  private *owned(): Generator<readonly Box[]> {
    const { properties } = this;
    const { body, to } = this.box("iprp");
    for (const { type, body: start } of this.boxesIn(body, to)) {
      if (type !== "ipma") continue;
      const read = this.numbersFrom(start + 4);
      // Le premier bit d'un rang dit seulement si la propriété est indispensable.
      const wide = ((this.bytes[start + 3] ?? 0) & 1) === 1;
      const rank = () => (wide ? read(2) & 0x7fff : read(1) & 0x7f);
      for (let items = read(4); items > 0; items--) {
        read(this.bytes[start] === 0 ? 2 : 4);
        yield Array.from({ length: read(1) }, rank).flatMap((index) => properties[index - 1] ?? []);
      }
    }
  }

  /** Une de ces images n'est-elle recadrée que par une consigne ? Ce qu'elle cache partirait avec elle, et réapparaîtrait chez qui l'efface. */
  get hidesPixels(): boolean {
    return [...this.owned()].some((properties) => {
      const [whole, shown] = ["ispe", "clap"].map((wanted) => properties.find(({ type }) => type === wanted));
      if (shown === undefined) return false;
      if (whole === undefined) throw new UnreadablePhotoError();
      const [full, part] = [this.numbersFrom(whole.body + 4), this.numbersFrom(shown.body)];
      // La largeur, puis la hauteur ; celles à montrer sont des fractions. Tout se lit avant de comparer : ces nombres se suivent.
      const sides = [0, 1].map(() => ({ points: full(4), over: part(4), under: part(4) }));
      return sides.some(({ points, over, under }) => points > SMALLEST && points - over / under >= ROUNDING);
    });
  }

  /** Une copie du répertoire, où il ne reste que ce qui sert à dessiner. `shelf` : ce qui est rangé avec lui. */
  cleaned(shelf: Shelf): Bytes {
    const out = this.bytes.slice();
    const own = boxFrom(out, 0, out.length);
    const list = this.box("iprp");
    const useless = [
      ...this.boxesIn(own.body + 4, own.to).filter(({ type, body, to }) => !DIRECTORY.has(type) || (type === "dinf" && !sameBytes(this.bytes.subarray(body, to), IN_THIS_FILE))),
      ...this.boxesIn(list.body, list.to).filter(({ type }) => !PROPERTIES.has(type)),
    ];
    for (const box of useless) {
      out.set(FREE, box.from + 4);
      out.fill(0, box.body, box.to);
    }
    for (const gap of this.inside.flatMap((zone) => gaps(zone, shelf.images))) out.set(blank(gap, shelf.notes), gap.from);
    const writer = this.box("hdlr");
    out.fill(0, writer.body + WRITER_AT, writer.to);
    // Un nom devient des espaces : ce qui dit le genre d'un texte, juste derrière, ne bouge pas.
    for (const { name, rest } of this.elements()) out.fill(0x20, name.from, name.to).fill(0, rest.from, rest.to);
    for (const property of this.properties) {
      const profile = property.body + 4;
      if (PERSONAL.has(property.type)) out.fill(0, property.body + (UNVERSIONED.has(property.type) ? 0 : 4), property.to);
      else if (!DRAWING.has(property.type)) throw new UnreadablePhotoError();
      else if (property.type === "colr" && PROFILES.has(lettersOf(out.subarray(property.body, profile)))) out.set(cleanedProfile(out.slice(profile, property.to)), profile);
    }
    return out;
  }
}

/** Ce qui, dans une zone, n'appartient à aucune image. */
function gaps(zone: Range, images: readonly Range[]): Range[] {
  const found: Range[] = [];
  let at = zone.from;
  for (const { from, to } of images.toSorted((one, other) => one.from - other.from)) {
    if (from > at && at < zone.to) found.push({ from: at, to: Math.min(from, zone.to) });
    at = Math.max(at, to);
  }
  if (at < zone.to) found.push({ from: at, to: zone.to });
  return found;
}

/** Ce qui prend la place d'autre chose qu'une image : des zéros, et ce qu'il reste des notes là où il y en avait. */
function blank({ from, to }: Range, notes: readonly Note[]): Bytes {
  const out = new Uint8Array(to - from);
  for (const note of notes) if (note.from >= from && note.to <= to) out.set(note.left, note.from - from);
  return out;
}

/** Une zone du fichier, où seules les images restent. */
async function onlyImages(photo: PhotoFile, zone: Range, { images, notes }: Shelf): Promise<Piece[]> {
  const pieces: Piece[] = [];
  let at = zone.from;
  for (const gap of gaps(zone, images)) {
    pieces.push({ from: at, to: gap.from });
    // Par fenêtres : ce qui n'est pas une image peut être une vidéo entière. Ce qui était déjà vide reste le fichier.
    const empty = blank(gap, notes);
    for (let from = gap.from; from < gap.to; from += WINDOW_BYTES) {
      const bytes = await photo.bytes(from, Math.min(WINDOW_BYTES, gap.to - from));
      pieces.push(rewritten(from, bytes, empty.subarray(from - gap.from, from - gap.from + bytes.length)));
    }
    at = gap.to;
  }
  return [...pieces, { from: at, to: zone.to }];
}

export function isHeif(start: Bytes): boolean {
  if (lettersOf(start.subarray(4, 8)) !== "ftyp") return false;
  const length = Math.min(new DataView(start.buffer, start.byteOffset).getUint32(0), start.length);
  for (let at = 8; at + 4 <= length; at += 4) if (PHOTO_BRANDS.has(lettersOf(start.subarray(at, at + 4)))) return true;
  return false;
}

/** Une image du fichier, dont tous les octets doivent être là où l'on sait les garder. */
function located({ from, to }: Range, zones: readonly Range[]): Range {
  // Longueur nulle : « jusqu'au bout », qu'on ne sait pas situer.
  if (to === from || !zones.some((zone) => from >= zone.from && to <= zone.to)) throw new UnreadablePhotoError();
  return { from, to };
}

type Element = Place & { readonly type: string };

/** Lit une note : celle de l'appareil, qu'un nombre fait commencer un peu plus loin, ou un texte. */
async function readNote(photo: PhotoFile, directory: Directory, { type, ...place }: Element): Promise<Note> {
  const { inside, from, to } = place;
  const length = Math.min(to - from, WINDOW_BYTES);
  const bytes = inside ? directory.bytes.subarray(from, from + length) : await photo.bytes(from, length);
  if (type !== "Exif" || length < 4) return { ...place, clues: type === "mime" ? cluesInText(bytes) : [], left: new Uint8Array() };
  const { clues, density } = readExif(bytes.subarray(4 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(0)));
  const left = [newNotes(density), newNotes(null)].find((notes) => notes.length <= length);
  return { ...place, clues, left: left ?? new Uint8Array() };
}

/** Tout ce que range le répertoire, avec son genre. */
function elementsIn(directory: Directory): Element[] {
  const types = new Map(directory.elements().map(({ id, type }) => [id, type]));
  if (!IMAGES.has(types.get(directory.primary) ?? "")) throw new UnreadablePhotoError();
  // Un élément que le répertoire n'annonce pas n'intéresse aucun lecteur : rien ne le garde.
  const elements = [...directory.places()].flatMap((place) => {
    const type = types.get(place.item);
    return type === undefined ? [] : [{ ...place, type }];
  });
  if (elements.some(({ type }) => !IMAGES.has(type) && !NOTES.has(type))) throw new UnreadablePhotoError();
  return elements;
}

/** Ce qu'il y a à garder dans ces zones, rangées avec le répertoire ou non, et ce qu'on y écrit à la place des notes. */
function shelfIn(zones: readonly Range[], inside: boolean, elements: readonly Element[], notes: readonly Note[]): Shelf {
  return {
    images: elements.filter((element) => IMAGES.has(element.type) && element.inside === inside).map((image) => located(image, zones)),
    notes: notes.filter((note) => note.inside === inside),
  };
}

/** Une boîte où il ne reste que des images ; toute autre que celles-là devient une place libre. */
async function emptied(photo: PhotoFile, box: Box, shelf: Shelf): Promise<Piece[]> {
  const head = (await photo.bytes(box.from, box.body - box.from)).slice();
  const free = head.slice();
  if (box.type !== "mdat") free.set(FREE, 4);
  return [rewritten(box.from, head, free), ...(await onlyImages(photo, { from: box.body, to: box.to }, shelf))];
}

export async function readHeif(photo: PhotoFile): Promise<Stripped> {
  const boxes = await outerBoxes(photo);
  const [meta, ...others] = boxes.filter(({ type }) => type === "meta" || type === "moov");
  // « moov » : une suite d'images, rangée comme une vidéo.
  if (meta?.type !== "meta" || others.length > 0 || meta.to - meta.from > DIRECTORY_MAX_BYTES) throw new UnreadablePhotoError();
  const directory = new Directory((await photo.bytes(meta.from, meta.to - meta.from)).slice());
  const zones = boxes.filter(({ type }) => type === "mdat").map(({ body, to }) => ({ from: body, to }));
  const elements = elementsIn(directory);
  if (directory.hidesPixels) throw new HiddenPartError();
  const notes: Note[] = [];
  for (const element of elements.filter(({ type }) => NOTES.has(type))) notes.push(await readNote(photo, directory, element));
  const inside = shelfIn(directory.inside, true, elements, notes);
  const outside = shelfIn(zones, false, elements, notes);
  const clues = new Set<Clue>([...(boxes.some(({ type }) => type === "mpvd") ? ["video" as const] : []), ...notes.flatMap((note) => note.clues)]);

  const kept: Piece[] = [];
  // Derrière le dernier élément, plus rien n'a d'adresse à garder : tout s'en va, comme la vidéo d'une photo animée.
  const last = boxes.findLastIndex((box) => box === meta || [...outside.images, ...outside.notes].some(({ from }) => from >= box.body && from < box.to));
  for (const box of boxes.slice(0, last + 1)) {
    if (box === meta) kept.push(rewritten(box.from, directory.bytes, directory.cleaned(inside)));
    else if (box.type === "ftyp") kept.push({ from: box.from, to: box.to });
    else kept.push(...(await emptied(photo, box, outside)));
  }
  // Le sens de l'image est ici une de ses propriétés, que tous les lecteurs suivent : il ne bouge pas.
  return { clues, orientation: 1, pieces: () => kept };
}
