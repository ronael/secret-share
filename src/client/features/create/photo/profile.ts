/**
 * Le profil de couleurs joint à une image dit ce que vaut chacune de ses couleurs. Joint par un ordinateur à une
 * capture, il dit aussi sur quel écran : son nom, parfois son numéro de série et le jour où il a été fabriqué.
 * Ici non plus, on ne cherche pas ce qui serait gênant : seul ce qui sert aux couleurs reste, à la même place.
 * Spécification : ICC.1:2022.
 */
import type { Bytes } from "../../../../crypto";
import { lettersOf, startsWith } from "./photo-file";
import { sameBytes } from "./stripped";

const names = (list: string): ReadonlySet<string> => new Set(list.split(" "));

/** Le blanc, les trois couleurs, leurs courbes et leurs tables : tout ce qu'un lecteur suit pour les rendre. */
const COLORS = names("wtpt bkpt chad chrm cicp lumi rXYZ gXYZ bXYZ rTRC gTRC bTRC kTRC aarg aagg aabg A2B0 A2B1 A2B2 A2B3 B2A0 B2A1 B2A2 B2A3 D2B0 D2B1 D2B2 D2B3 B2D0 B2D1 B2D2 B2D3 gamt");

/** Les espaces de couleurs que tout le monde partage. Leur nom ne dit rien de personne, et des lecteurs s'y fient. */
const SHARED = new Set(["sRGB", "sRGB IEC61966-2.1", "Display P3", "Apple RGB", "Adobe RGB (1998)", "ProPhoto RGB", "Generic RGB Profile", "Generic Gray Gamma 2.2 Profile", "Dot Gain 20%"]);
/** Ce que ceux-là contiennent en plus des couleurs. Autre chose, et ce n'en est pas un, quel que soit son nom. */
const DESCRIBING = names("desc dscm cprt dmnd dmdd vued view meas tech");

const HEADER_BYTES = 128;
/** Dans l'en-tête : la date, l'ordinateur, le fabricant et le modèle de l'écran, l'auteur, l'empreinte du tout, et une place libre. */
const HEADER_SAYS: readonly (readonly [number, number])[] = [
  [24, 36],
  [40, 44],
  [48, 56],
  [80, HEADER_BYTES],
];

const COUNT_BYTES = 4;
const ENTRY_BYTES = 12;
/** Un réglage commence par son genre, sur quatre lettres ; suivi de zéros, c'est un texte ou une table vide. */
const KIND_BYTES = 4;

interface Tag {
  readonly name: string;
  readonly from: number;
  readonly to: number;
}

/** Les réglages d'un profil, d'après sa table ; null s'il est abîmé. */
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
  return tags.every(({ to }) => to <= profile.length) ? tags : null;
}

const UTF16 = new TextDecoder("utf-16be");

/** Le nom du profil : une longueur, puis des lettres ; ou, plus récent, l'adresse d'un texte par langue. */
function nameOf(profile: Bytes, tags: readonly Tag[]): string {
  const tag = tags.find(({ name }) => name === "desc");
  if (tag === undefined || tag.to - tag.from < 28) return "";
  const content = profile.subarray(tag.from, tag.to);
  const number = (at: number) => new DataView(content.buffer, content.byteOffset, content.length).getUint32(at);
  if (startsWith(content, "desc")) return lettersOf(content.subarray(12, 12 + number(8))).replace("\0", "");
  return UTF16.decode(content.subarray(number(24), number(24) + number(20)));
}

/** Le même profil, réduit à ce qui sert aux couleurs ; lui-même s'il ne disait rien d'autre. */
export function cleanedProfile(profile: Bytes): Bytes {
  const out = new Uint8Array(profile.length);
  const tags = tagsOf(profile);
  // Abîmé, aucun lecteur ne le suit : autant qu'il soit vide.
  if (tags === null) return out;
  if (SHARED.has(nameOf(profile, tags)) && tags.every(({ name }) => COLORS.has(name) || DESCRIBING.has(name))) return profile;
  out.set(profile.subarray(0, HEADER_BYTES + COUNT_BYTES + tags.length * ENTRY_BYTES));
  for (const [from, to] of HEADER_SAYS) out.fill(0, from, to);
  for (const { name, from, to } of tags) out.set(profile.subarray(from, COLORS.has(name) ? to : Math.min(to, from + KIND_BYTES)), from);
  return sameBytes(profile, out) ? profile : out;
}
