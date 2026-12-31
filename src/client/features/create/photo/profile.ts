/**
 * Le profil de couleurs joint à une image dit ce que vaut chacune de ses couleurs. Joint par un ordinateur à une
 * capture, il dit aussi sur quel écran : son nom, parfois son numéro de série et le jour où il a été fabriqué.
 * Ici non plus, on ne cherche pas ce qui serait gênant : seul ce qui sert aux couleurs reste, à la même place.
 * Spécification : ICC.1:2022.
 */
import type { Bytes } from "../../../../crypto";
import { crc32 } from "../checksum";
import { lettersOf, startsWith } from "./photo-file";
import { sameBytes } from "./stripped";

const names = (list: string): ReadonlySet<string> => new Set(list.split(" "));

/** Le blanc, les trois couleurs, leurs courbes et leurs tables : tout ce qu'un lecteur suit pour les rendre. */
const COLORS = names("wtpt bkpt chad chrm cicp lumi rXYZ gXYZ bXYZ rTRC gTRC bTRC kTRC aarg aagg aabg A2B0 A2B1 A2B2 A2B3 B2A0 B2A1 B2A2 B2A3 D2B0 D2B1 D2B2 D2B3 B2D0 B2D1 B2D2 B2D3 gamt");

/** Les espaces de couleurs que tout le monde partage. Leur nom ne dit rien de personne, et des lecteurs s'y fient. */
const SHARED: ReadonlySet<string> = new Set([
  "sRGB", "sRGB IEC61966-2.1", "Display P3", "Display P3 Gamut with sRGB Transfer", "Adobe RGB (1998)", "Apple RGB", "ProPhoto RGB",
  "Generic RGB Profile", "Generic Gray Profile", "Generic Gray Gamma 2.2 Profile", "Generic CMYK Profile", "Gray Gamma 2.2", "Dot Gain 15%", "Dot Gain 20%",
  "Rec. ITU-R BT.709-5", "Rec. ITU-R BT.2020-1", "SMPTE RP 431-2-2007 DCI (P3)", "Coated FOGRA39 (ISO 12647-2:2004)", "U.S. Web Coated (SWOP) v2",
]);
/** Le nom de tout autre profil, une fois nettoyé : le sien est souvent celui de l'écran. */
export const PROFILE_NAME = "ICC Profile";
export const isSharedName = (name: string): boolean => name === PROFILE_NAME || SHARED.has(name);

/**
 * Les profils que les applications recopient d'une image à l'autre : leur date est la leur, jamais celle de l'image.
 * Chacun se reconnaît à sa longueur et à sa somme de contrôle. Un autre, même sous le même nom, a pu être fabriqué exprès.
 */
const STANDARD: ReadonlySet<string> = new Set([
  "3144:182ea552", "456:faa4c4dc", // sRGB
  "536:b4b5d327", "536:f034a213", "548:9e31bf9f", "548:606480c9", "520:440ce109", // Display P3
  "560:5c42d70e", "560:ed6fd78c", "544:3d3188fa", "552:321f035f", "552:66f0006b", "940:2aa0333f", // Adobe RGB, Apple RGB, ProPhoto RGB
  "1960:4ccfbf1d", "1328:6c85f8db", "1428:77032ec8", "1992:c5ef7ae0", "1456:7491d9e7", "2008:12eb823e", // Generic RGB
  "912:1e76d5b8", "4456:b249b549", "4508:b32f84fc", // des gris
]);

const HEADER_BYTES = 128;
/** Dans l'en-tête : le logiciel, la date, l'ordinateur, le fabricant et le modèle de l'écran, l'auteur, l'empreinte du tout, et une place libre. */
const HEADER_SAYS: readonly (readonly [number, number])[] = [
  [4, 8],
  [24, 36],
  [40, 44],
  [48, 56],
  [80, HEADER_BYTES],
];
/** Comment rendre les couleurs qui dépassent : chaque application y écrit son choix, dans le même profil. */
const INTENT: readonly [number, number] = [64, 68];

const COUNT_BYTES = 4;
const ENTRY_BYTES = 12;
/** Un réglage commence par son genre, sur quatre lettres ; suivi de zéros, c'est un texte ou une table vide. */
const KIND_BYTES = 4;

interface Tag {
  readonly name: string;
  readonly from: number;
  readonly to: number;
}

function isStandard(profile: Bytes): boolean {
  const same = profile.slice();
  same.fill(0, ...INTENT);
  return STANDARD.has(`${same.length}:${crc32(same).toString(16)}`);
}

/** Les réglages d'un profil, d'après sa table, sans ceux qui débordent : aucun lecteur ne les suit. Null si elle-même est abîmée. */
function tagsOf(profile: Bytes): Tag[] | null {
  if (profile.length < HEADER_BYTES + COUNT_BYTES || !startsWith(profile.subarray(36), "acsp")) return null;
  const view = new DataView(profile.buffer, profile.byteOffset, profile.length);
  const count = view.getUint32(HEADER_BYTES);
  if (HEADER_BYTES + COUNT_BYTES + count * ENTRY_BYTES > profile.length) return null;
  const tags = Array.from({ length: count }, (_, index) => {
    const at = HEADER_BYTES + COUNT_BYTES + index * ENTRY_BYTES;
    const from = view.getUint32(at + 4);
    return { name: lettersOf(profile.subarray(at, at + 4)), from, to: from + view.getUint32(at + 8) };
  });
  return tags.filter(({ to }) => to <= profile.length);
}

const UTF16 = new TextDecoder("utf-16be");

/** Devant le nom, dans la forme d'aujourd'hui : une seule langue, la longueur, puis l'adresse du texte. */
const RECENT_HEAD_BYTES = 28;
/** Dans celle d'avant, sa longueur devant ; derrière, un zéro, et la place de deux autres écritures du même nom. */
const FORMER_HEAD_BYTES = 12;
const FORMER_TAIL_BYTES = 79;

/** Le nom du profil : une longueur, puis des lettres ; ou, plus récent, l'adresse d'un texte par langue. */
function nameOf(content: Bytes): string {
  if (content.length < RECENT_HEAD_BYTES) return "";
  const number = (at: number) => new DataView(content.buffer, content.byteOffset, content.length).getUint32(at);
  const former = startsWith(content, "desc");
  const name = former ? lettersOf(content.subarray(FORMER_HEAD_BYTES, FORMER_HEAD_BYTES + number(8))) : UTF16.decode(content.subarray(number(24), number(24) + number(20)));
  return name.split("\0", 1)[0] ?? "";
}

/** Le réglage qui nomme le profil, avec ce seul nom, écrit dans la même forme. Sans nom, des lecteurs diraient le profil abîmé. */
function named(content: Bytes): Bytes {
  const own = nameOf(content);
  const name = SHARED.has(own) ? own : PROFILE_NAME;
  const out = new Uint8Array(content.length);
  out.set(content.subarray(0, KIND_BYTES));
  const recent = startsWith(content, "mluc");
  const room = recent ? Math.floor((content.length - RECENT_HEAD_BYTES) / 2) : content.length - FORMER_HEAD_BYTES - FORMER_TAIL_BYTES;
  if (room < 0 || !(recent || startsWith(content, "desc"))) return out;
  // À la place d'un nom très court, « ICC Profile » ne tiendrait pas.
  const letters = Uint8Array.from(name.length <= room ? name : "ICC".slice(0, room), (letter) => letter.charCodeAt(0));
  const view = new DataView(out.buffer);
  if (!recent) {
    view.setUint32(8, letters.length + 1);
    out.set(letters, FORMER_HEAD_BYTES);
    return out;
  }
  for (const [at, value] of [[8, 1], [12, 12], [16, 0x656e5553], [20, letters.length * 2], [24, RECENT_HEAD_BYTES]] as const) view.setUint32(at, value);
  for (const [index, letter] of letters.entries()) view.setUint16(RECENT_HEAD_BYTES + index * 2, letter);
  return out;
}

/** Ce qui reste d'un profil, chaque chose à sa place ; des zéros ailleurs. */
function colorsOnly(profile: Bytes): Bytes {
  const out = new Uint8Array(profile.length);
  const tags = tagsOf(profile);
  // Abîmé, aucun lecteur ne le suit : autant qu'il soit vide.
  if (tags === null) return out;
  const contentOf = ({ from, to }: Tag) => profile.subarray(from, to);
  for (const tag of tags.filter(({ name }) => !COLORS.has(name))) out.set(tag.name === "desc" ? named(contentOf(tag)) : contentOf(tag).subarray(0, KIND_BYTES), tag.from);
  // Les couleurs, puis l'en-tête, passent après le reste : s'ils partagent leur place avec un texte, ce sont eux qui restent.
  for (const tag of tags.filter(({ name }) => COLORS.has(name))) out.set(contentOf(tag), tag.from);
  const count = new DataView(profile.buffer, profile.byteOffset, profile.length).getUint32(HEADER_BYTES);
  out.set(profile.subarray(0, HEADER_BYTES + COUNT_BYTES + count * ENTRY_BYTES));
  for (const [from, to] of HEADER_SAYS) out.fill(0, from, to);
  return out;
}

/** Le même profil, réduit à ce qui sert aux couleurs et à un nom ; lui-même s'il ne disait rien d'autre. */
export function cleanedProfile(profile: Bytes): Bytes {
  if (isStandard(profile)) return profile;
  const cleaned = colorsOnly(profile);
  return sameBytes(profile, cleaned) ? profile : cleaned;
}
