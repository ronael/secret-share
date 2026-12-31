/** De quoi monter une photo octet par octet, avec ce qu'un appareil y écrit. */
export const latin1 = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
export const u16 = (value: number) => [value >>> 8, value & 0xff];
export const u32 = (value: number) => [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
export const u32le = (value: number) => u32(value).toReversed();

/** Des octets mis bout à bout ; un texte vaut un octet par lettre. */
export function bytes(...pieces: (string | number | readonly number[] | Uint8Array)[]): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(pieces.flatMap((piece) => (typeof piece === "number" ? [piece] : [...(typeof piece === "string" ? latin1(piece) : piece)])));
}

const entry = (tag: number, type: number, count: number, value: readonly number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value];
const side = (orientation: number) => entry(0x0112, 3, 1, [...u16(orientation), 0, 0]);
const unitOf = (unit: number) => entry(0x0128, 3, 1, [...u16(unit), 0, 0]);

/** Une taille d'impression : combien de points, en largeur puis en hauteur, chacun une fraction ; par pouce (2), ou par centimètre (3). */
export type Density = readonly [across: readonly [number, number], down: readonly [number, number], unit?: number];

/** Les couleurs d'une photo, telles que l'appareil les annonce : un nombre, et la règle qu'il suit pour ranger ses fichiers. */
export type Colors = readonly [space: number, rule: "R03" | "R98"];

/**
 * Le petit répertoire qu'écrit un appareil : une marque, un sens, une date, un lieu. Les adresses comptent depuis son
 * début. `shot` : un temps de pose, qu'un scanner n'a pas.
 */
export function exif({ orientation = 1, place = true, date = true, device = true, shot = false, density = null as Density | null, colors = null as Colors | null } = {}): Uint8Array<ArrayBuffer> {
  const [across = [0, 0], down = [0, 0], unit] = density ?? [];
  const main = [
    ...(device ? [entry(0x010f, 2, 4, [...latin1("Moi\0")])] : []),
    side(orientation),
    ...(density === null ? [] : [entry(0x011a, 5, 1, u32(0x280)), entry(0x011b, 5, 1, u32(0x288))]),
    ...(unit === undefined ? [] : [unitOf(unit)]),
    ...(date || shot || colors !== null ? [entry(0x8769, 4, 1, u32(0x100))] : []),
    ...(place ? [entry(0x8825, 4, 1, u32(0x200))] : []),
  ];
  const [space = 1, rule = ""] = colors ?? [];
  const taken = [
    ...(shot ? [entry(0x829a, 5, 1, u32(0x290))] : []),
    ...(date ? [entry(0x9003, 2, 20, u32(0x150))] : []),
    ...(colors === null ? [] : [entry(0xa001, 3, 1, [...u16(space), 0, 0]), entry(0xa005, 4, 1, u32(0x2a0))]),
  ];
  const content = new Uint8Array(0x300);
  content.set(bytes("MM", 0, 42, u32(8), u16(main.length), main.flat(), u32(0)));
  content.set(bytes(u16(taken.length), taken.flat(), u32(0)), 0x100);
  content.set(latin1("2026:12:24 18:42:07\0"), 0x150);
  content.set(bytes(u16(1), entry(0x0002, 5, 3, u32(0x250)), u32(0)), 0x200);
  content.set(bytes(...[...across, ...down, 1, 250].map(u32)), 0x280);
  content.set(bytes(u16(1), entry(0x0001, 2, 4, [...latin1(`${rule}\0`)]), u32(0)), 0x2a0);
  return content;
}

/** Le même répertoire, vidé de tout sauf du sens de l'image. */
export const sideOnly = (orientation: number) => bytes("MM", 0, 42, u32(8), u16(1), side(orientation), u32(0));

/** Vidé de tout, sauf du sens de l'image et de sa taille d'impression, en points par pouce. */
export const measuresOnly = (orientation: number, across: number, down = across) =>
  bytes("MM", 0, 42, u32(8), u16(4), side(orientation), entry(0x011a, 5, 1, u32(62)), entry(0x011b, 5, 1, u32(70)), unitOf(2), u32(0), u32(across), u32(1), u32(down), u32(1));

/** Ce qui annonce les couleurs « Adobe RGB », et rien d'autre : deux répertoires, le premier rangé à cette adresse. */
const adobe = (at: number) =>
  bytes(u16(2), entry(0xa001, 3, 1, [0xff, 0xff, 0, 0]), entry(0xa005, 4, 1, u32(at + 30)), u32(0), u16(1), entry(0x0001, 2, 4, [...latin1("R03\0")]), u32(0));

/** Vidé de tout, sauf du sens de l'image et de ces couleurs ; puis la même chose, avec sa taille d'impression. */
export const adobeOnly = (orientation: number) => bytes("MM", 0, 42, u32(8), u16(2), side(orientation), entry(0x8769, 4, 1, u32(38)), u32(0), adobe(38));
export const adobeAndMeasures = (orientation: number, across: number) => {
  const printed = [entry(0x011a, 5, 1, u32(74)), entry(0x011b, 5, 1, u32(82)), unitOf(2)].flat();
  return bytes("MM", 0, 42, u32(8), u16(5), side(orientation), printed, entry(0x8769, 4, 1, u32(90)), u32(0), [across, 1, across, 1].flatMap(u32), adobe(90));
};

/** Un morceau de JPEG : sa marque, sa longueur, son contenu. */
export const segment = (marker: number, content: Uint8Array | string) => bytes(0xff, marker, u16(content.length + 2), content);

const START = bytes(0xff, 0xd8);
const END = bytes(0xff, 0xd9);
const TABLES = bytes(segment(0xdb, "table"), segment(0xc0, "taille"), segment(0xc4, "codes"));
// Dans les données de l'image, « FF 00 » est un octet FF, et « FF D0 » à « FF D7 » une reprise : rien de cela n'est la fin.
const IMAGE = bytes(segment(0xda, "balayage"), 1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 0xff, 0xd7, 5);

/** Une photo qui ne dit que son image (`PLAIN`), et ses morceaux. */
export const JPEG = { START, TABLES, IMAGE, END, PLAIN: bytes(START, TABLES, IMAGE, END) };

/** La même, avec tout ce qu'un téléphone y ajoute : où, quand, et lequel. */
export const talkative = (parts?: Parameters<typeof exif>[0]) => bytes(START, segment(0xe1, bytes("Exif", 0, 0, exif(parts))), TABLES, IMAGE, END);

/** Un morceau de HEIC ou d'AVIF : sa longueur, son nom, son contenu. */
export const box = (type: string, ...content: Parameters<typeof bytes>) => {
  const body = bytes(...content);
  return bytes(u32(body.length + 8), type, body);
};

/** Un AVIF de 96 × 64 points, dont une consigne ne montre que 48 × 32 : le reste de l'image est toujours dans le fichier. */
export const onlyHidden = () => {
  const start = box("ftyp", "avif", u32(0), "mif1avif");
  const image = "les pixels de toute l'image";
  const directory = (at: number) =>
    box(
      "meta",
      u32(0),
      box("hdlr", u32(0), u32(0), "pict", new Uint8Array(13)),
      box("pitm", u32(0), u16(1)),
      box("iinf", u32(0), u16(1), box("infe", 2, 0, 0, 0, u16(1), u16(0), "av01", 0)),
      box("iprp", box("ipco", box("ispe", u32(0), u32(96), u32(64)), box("clap", [48, 1, 32, 1, 0, 1, 0, 1].flatMap(u32))), box("ipma", u32(0), u32(1), u16(1), 2, 0x81, 0x82)),
      box("iloc", u32(0), 0x44, 0x00, u16(1), u16(1), u16(0), u16(1), u32(at), u32(image.length)),
    );
  return bytes(start, directory(start.length + directory(0).length + 8), box("mdat", image));
};

/** Le profil sRGB que Chrome et Android joignent à leurs images, copié tel quel d'une image de Chrome. */
export const SRGB = Uint8Array.from(
  Buffer.from(
    "AAAByAAAAAAEMAAAbW50clJHQiBYWVogB+AAAQABAAAAAAAAYWNzcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAPbWAAEAAAAA0y0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJZGVzYwAAAPAAAAAkclhZWgAAARQAAAAUZ1hZWgAAASgAAAAUYlhZWgAAATwAAAAUd3RwdAAAAVAAAAAUclRSQwAAAWQAAAAoZ1RSQwAAAWQAAAAoYlRSQwAAAWQAAAAoY3BydAAAAYwAAAA8bWx1YwAAAAAAAAABAAAADGVuVVMAAAAIAAAAHABzAFIARwBCWFlaIAAAAAAAAG+iAAA49QAAA5BYWVogAAAAAAAAYpkAALeFAAAY2lhZWiAAAAAAAAAkoAAAD4QAALbPWFlaIAAAAAAAAPbWAAEAAAAA0y1wYXJhAAAAAAAEAAAAAmZmAADypwAADVkAABPQAAAKWwAAAAAAAAAAbWx1YwAAAAAAAAABAAAADGVuVVMAAAAgAAAAHABHAG8AbwBnAGwAZQAgAEkAbgBjAC4AIAAyADAAMQA2",
    "base64",
  ),
);

/**
 * Un profil de couleurs, comme en joint un ordinateur à une capture : ce que valent ses couleurs, mais aussi le
 * nom de l'écran, son numéro de série, et la date du réglage. `recent` : son nom écrit dans la forme d'aujourd'hui.
 * `clear` : ce qu'il doit en rester, chaque chose à sa place, avec pour seul texte ce nom-là.
 */
export function profile({ name = "DELL U2720Q", device = true, recent = false, clear = null as string | null } = {}): Uint8Array<ArrayBuffer> {
  const zeros = (length: number) => new Uint8Array(length);
  /** Des octets qui ne servent pas aux couleurs : effacés, mais toujours là. */
  const said = (...content: Parameters<typeof bytes>) => (clear === null ? bytes(...content) : zeros(bytes(...content).length));
  const shown = clear ?? name;
  const rest = name.length - shown.length;
  const wide = (text: string) => [...latin1(text)].flatMap((letter) => [0, letter]);
  const naming = recent
    ? bytes("mluc", u32(0), u32(1), u32(12), "enUS", u32(shown.length * 2), u32(28), wide(shown), zeros(rest * 2))
    : bytes("desc", u32(0), u32(shown.length + 1), shown, 0, zeros(rest + 78));
  const tags: (readonly [string, Uint8Array])[] = [
    ["desc", naming],
    ["cprt", bytes("text", said("Camille, 2026", 0))],
    ["rXYZ", bytes("XYZ ", u32(0), "le rouge....")],
    ...(device ? [["mmod", bytes("mmod", said(u32(0), "serie 0042"))] as const] : []),
    ["rTRC", bytes("curv", u32(0), u32(1), 2, 51)],
  ];
  const table = 128 + 4 + tags.length * 12;
  const starts = tags.map((_, index) => table + bytes(...tags.slice(0, index).map(([, content]) => content)).length);
  const total = table + bytes(...tags.map(([, content]) => content)).length;
  return bytes(
    u32(total),
    said("appl"),
    u32(0x02100000),
    "mntrRGB XYZ ",
    said(u16(2026), u16(12), u16(24), u16(18), u16(42), u16(7)),
    "acsp",
    said("APPL"),
    "drap",
    said("DELL", "41b2"),
    "attribut",
    "rend",
    "l'illuminant",
    said("appl", "l'empreinte....."),
    zeros(28),
    u32(tags.length),
    ...tags.map(([tag, content], index) => bytes(tag, u32(starts[index] ?? 0), u32(content.length))),
    ...tags.map(([, content]) => content),
  );
}
