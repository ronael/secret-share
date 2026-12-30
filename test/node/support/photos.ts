/** De quoi monter une photo octet par octet, avec ce qu'un appareil y écrit. */
export const latin1 = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
export const u16 = (value: number) => [value >>> 8, value & 0xff];
export const u32 = (value: number) => [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
export const u32le = (value: number) => u32(value).toReversed();

/** Des octets mis bout à bout ; un texte vaut un octet par lettre. */
export function bytes(...pieces: (string | number | readonly number[] | Uint8Array)[]): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(pieces.flatMap((piece) => (typeof piece === "number" ? [piece] : [...(typeof piece === "string" ? latin1(piece) : piece)])));
}

/** Le petit répertoire qu'écrit un appareil : une marque, un sens, une date, un lieu. Les adresses comptent depuis son début. */
export function exif({ orientation = 1, place = true, date = true, device = true } = {}): Uint8Array<ArrayBuffer> {
  const entry = (tag: number, type: number, count: number, value: readonly number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value];
  const main = [
    ...(device ? [entry(0x010f, 2, 4, [...latin1("Moi\0")])] : []),
    entry(0x0112, 3, 1, [...u16(orientation), 0, 0]),
    ...(date ? [entry(0x8769, 4, 1, u32(0x100))] : []),
    ...(place ? [entry(0x8825, 4, 1, u32(0x200))] : []),
  ];
  const content = new Uint8Array(0x300);
  content.set(bytes("MM", 0, 42, u32(8), u16(main.length), main.flat(), u32(0)));
  content.set(bytes(u16(1), entry(0x9003, 2, 20, u32(0x150)), u32(0)), 0x100);
  content.set(latin1("2026:12:24 18:42:07\0"), 0x150);
  content.set(bytes(u16(1), entry(0x0002, 5, 3, u32(0x250)), u32(0)), 0x200);
  return content;
}

/** Le même répertoire, vidé de tout sauf du sens de l'image. */
export const sideOnly = (orientation: number) => bytes("MM", 0, 42, u32(8), u16(1), u16(0x0112), u16(3), u32(1), u16(orientation), 0, 0, u32(0));

/** Un morceau de JPEG : sa marque, sa longueur, son contenu. */
export const segment = (marker: number, content: Uint8Array | string) => bytes(0xff, marker, u16(content.length + 2), content);

const START = bytes(0xff, 0xd8);
const END = bytes(0xff, 0xd9);
const TABLES = bytes(segment(0xdb, "table"), segment(0xc0, "taille"), segment(0xc4, "codes"));
// Dans les données de l'image, « FF 00 » est un octet FF, et « FF D3 » une reprise : ni l'un ni l'autre n'est la fin.
const IMAGE = bytes(segment(0xda, "balayage"), 1, 2, 0xff, 0, 3, 0xff, 0xd3, 4);

/** Une photo qui ne dit que son image (`PLAIN`), et ses morceaux. */
export const JPEG = { START, TABLES, IMAGE, END, PLAIN: bytes(START, TABLES, IMAGE, END) };

/** La même, avec tout ce qu'un téléphone y ajoute : où, quand, et lequel. */
export const talkative = (parts?: Parameters<typeof exif>[0]) => bytes(START, segment(0xe1, bytes("Exif", 0, 0, exif(parts))), TABLES, IMAGE, END);

/**
 * Un profil de couleurs, comme en joint un ordinateur à une capture : ce que valent ses couleurs, mais aussi le
 * nom de l'écran, son numéro de série, et la date du réglage. `clear` : ce qu'il doit en rester, chaque chose à sa place.
 */
export function profile({ name = "DELL U2720Q", device = true, clear = false } = {}): Uint8Array<ArrayBuffer> {
  const zeros = (length: number) => new Uint8Array(length);
  /** Des octets qui ne servent pas aux couleurs : effacés, mais toujours là. */
  const said = (...content: Parameters<typeof bytes>) => (clear ? zeros(bytes(...content).length) : bytes(...content));
  const tags: (readonly [string, Uint8Array])[] = [
    ["desc", bytes("desc", said(u32(0), u32(name.length + 1), name, 0, zeros(78)))],
    ["cprt", bytes("text", said(u32(0), "Camille, 2026", 0))],
    ["rXYZ", bytes("XYZ ", u32(0), "le rouge....")],
    ...(device ? [["mmod", bytes("mmod", said(u32(0), "serie 0042"))] as const] : []),
    ["rTRC", bytes("curv", u32(0), u32(1), 2, 51)],
  ];
  const table = 128 + 4 + tags.length * 12;
  const starts = tags.map((_, index) => table + bytes(...tags.slice(0, index).map(([, content]) => content)).length);
  const total = table + bytes(...tags.map(([, content]) => content)).length;
  return bytes(
    u32(total),
    "appl",
    u32(0x02100000),
    "mntrRGB XYZ ",
    said(u16(2026), u16(12), u16(24), u16(18), u16(42), u16(7)),
    "acsp",
    said("APPL"),
    u32(0),
    said("DELL", "41b2"),
    zeros(12),
    "l'illuminant",
    said("appl", "l'empreinte....."),
    zeros(28),
    u32(tags.length),
    ...tags.map(([tag, content], index) => bytes(tag, u32(starts[index] ?? 0), u32(content.length))),
    ...tags.map(([, content]) => content),
  );
}
