/** Le profil de couleurs d'une photo : ce qu'il en reste, octet par octet, une fois retiré ce qui ne sert pas aux couleurs. */
import { describe, expect, it } from "vitest";
import { cleanedProfile } from "../../src/client/features/create/photo/profile";
import { bytes, latin1, profile, SRGB, u32 } from "./support/photos";

/** Ce qu'il reste d'un profil. Repassé, il ne change plus. */
function cleaned(content: Uint8Array<ArrayBuffer>) {
  const once = cleanedProfile(content);
  expect(cleanedProfile(once)).toBe(once);
  return once;
}

describe("profil de couleurs", () => {
  it("reste entier quand c'est celui que tout le monde partage, recopié tel quel", () => {
    expect(cleaned(SRGB)).toBe(SRGB);
    // Chaque application y choisit comment rendre les couleurs qui dépassent : ce n'est toujours pas un autre profil.
    const other = Uint8Array.from(SRGB);
    other[67] = 1;
    expect(cleaned(other)).toBe(other);
    // Une date de fabrication, et ce n'est plus celui-là.
    const dated = Uint8Array.from(SRGB);
    dated.set([7, 234, 0, 12, 0, 24], 24);
    expect(new TextDecoder("latin1").decode(cleaned(dated))).not.toContain("\x07\xea");
  });

  it("garde son nom s'il est partagé, mais ni sa date, ni son auteur, ni l'écran où il a été fait", () => {
    // Un logiciel de photo en fabrique un à chaque export, daté à la seconde.
    for (const device of [false, true]) {
      expect(cleaned(profile({ name: "sRGB", device }))).toEqual(profile({ name: "sRGB", device, clear: "sRGB" }));
      expect(cleaned(profile({ name: "Display P3", device, recent: true }))).toEqual(profile({ name: "Display P3", device, recent: true, clear: "Display P3" }));
    }
  });

  it("porte un nom neutre à la place d'un autre : sans nom, macOS le dit abîmé", () => {
    for (const recent of [false, true]) {
      for (const name of ["DELL U2720Q", "Bureau de Camille"]) expect(cleaned(profile({ name, recent })), name).toEqual(profile({ name, recent, clear: "ICC Profile" }));
      // À la place d'un nom plus court, un nom plus court.
      expect(cleaned(profile({ name: "iMac", recent }))).toEqual(profile({ name: "iMac", recent, clear: "ICC" }));
      expect(cleaned(profile({ name: "LG", recent }))).toEqual(profile({ name: "LG", recent, clear: "IC" }));
    }
  });

  it("perd ce qui traîne derrière lui", () => {
    const [said, behind] = [profile({ name: "sRGB" }), profile()];
    expect(cleaned(bytes(said, behind))).toEqual(bytes(profile({ name: "sRGB", clear: "sRGB" }), new Uint8Array(behind.length)));
    // Derrière une copie standard aussi : ce n'est plus tout à fait elle.
    expect(cleaned(bytes(SRGB, "Camille")).subarray(SRGB.length)).toEqual(new Uint8Array(7));
  });

  it("garde ses autres couleurs quand un seul de ses réglages déborde : des lecteurs les suivent encore", () => {
    /** Le quatrième réglage, celui du numéro de série, dit commencer au-delà de la fin. */
    const overflowing = (content: Uint8Array<ArrayBuffer>) => {
      content.set(u32(90_000), 128 + 4 + 3 * 12 + 4);
      return content;
    };
    const expected = overflowing(profile({ clear: "ICC Profile" }));
    // Plus personne ne sait où il commençait : son genre s'en va aussi.
    expected.set([0, 0, 0, 0], new TextDecoder("latin1").decode(expected).lastIndexOf("mmod"));
    expect(cleaned(overflowing(profile()))).toEqual(expected);
  });

  it("n'est plus rien quand aucun lecteur ne le suivrait", () => {
    const said = profile();
    for (const broken of [bytes("trop court"), ...[130, 180, 190].map((length) => said.slice(0, length)), bytes(said.subarray(0, 36), "????", said.subarray(40))]) {
      expect(cleaned(broken), String(broken.length)).toEqual(new Uint8Array(broken.length));
    }
  });

  it("garde ses couleurs quand le réglage qui le nomme est trop court pour un nom, ou écrit autrement", () => {
    // Le premier de sa table : son adresse, sa longueur, puis son contenu, juste derrière les cinq réglages.
    const [length, content] = [128 + 4 + 8, 128 + 4 + 5 * 12];
    for (const recent of [false, true]) {
      const [short, other] = [profile({ recent }), profile({ recent })];
      const expected = profile({ recent, clear: "ICC Profile" });
      expected.fill(0, content + 4, content + new DataView(expected.buffer).getUint32(length));
      short.set(u32(20), length);
      expect(cleaned(short), String(recent)).toEqual(bytes(expected.subarray(0, length), u32(20), expected.subarray(length + 4)));
      other.set(latin1("text"), content);
      expect(cleaned(other), String(recent)).toEqual(bytes(expected.subarray(0, content), "text", expected.subarray(content + 4)));
    }
  });
});
