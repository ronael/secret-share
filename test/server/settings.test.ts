import { describe, expect, it, vi } from "vitest";
import { readSettings } from "../../src/server/settings";

// Le site officiel, écrit ici en toutes lettres : une copie du projet a mis ses propres valeurs dans instance.ts.
vi.mock("../../src/project/config/instance.ts", () => ({
  instance: { name: "Read Once Secret", domain: "readoncesecret.com", sourceUrl: "https://github.com/ronael/secret-share" },
}));

const GIVEN = { SITE_NAME: "Coffre de l'Atelier", SITE_DOMAIN: "secrets.exemple.fr", SITE_OPERATOR: "Atelier Dupont", SITE_CONTACT: "contact@exemple.fr" };

const read = (changes: Record<string, string | undefined> = {}) => readSettings({ LANG: "fr_FR.UTF-8", ...GIVEN, ...changes });

/** Les réglages que le service dit refuser, dans l'ordre où il les nomme. */
const refused = (changes: Record<string, string | undefined>) => read(changes).problem?.match(/^SITE_\w+/gm) ?? [];

describe("réglages d'un site installé chez soi", () => {
  it("les garde tels qu'on les a écrits", () => {
    expect(read()).toEqual({
      problem: null,
      settings: { name: "Coffre de l'Atelier", domain: "secrets.exemple.fr", operator: "Atelier Dupont", contact: "contact@exemple.fr", legalUrl: null },
    });
  });

  it("demande d'un coup tout ce qui manque, avec un exemple à recopier", () => {
    const { settings, problem } = readSettings({ LANG: "fr_FR.UTF-8" });
    expect(settings).toBeNull();
    expect(problem).toBe(`Ce site n'est pas encore réglé : ses pages disent son nom, qui le tient et où lui écrire.

SITE_NAME manque : son nom, en haut de chaque page. Quarante signes au plus, et pas « Read Once Secret », le nom du site officiel.
  Par exemple : SITE_NAME="Coffre de l'Atelier"

SITE_DOMAIN manque : son adresse, sans « https:// » devant ni rien derrière. Pour un essai sur cette machine : localhost.
  Par exemple : SITE_DOMAIN="secrets.exemple.fr"

SITE_OPERATOR manque : la personne ou l'organisation qui le tient, nommée dans les mentions légales.
  Par exemple : SITE_OPERATOR="Atelier Dupont"

SITE_CONTACT manque : l'adresse e-mail où lui écrire et lui signaler un lien. Tout visiteur la voit.
  Par exemple : SITE_CONTACT="contact@exemple.fr"

Le guide : https://github.com/ronael/secret-share/blob/main/docs/self-hosting.fr.md`);
  });

  it("parle anglais à un système qui n'est pas en français", () => {
    const { problem } = readSettings({ ...GIVEN, SITE_NAME: "", LANG: "C.UTF-8" });
    expect(problem).toBe(`This site is not set up yet: its pages say its name, who runs it and where to write to them.

SITE_NAME is missing: its name, at the top of every page. Forty characters at most, and not "Read Once Secret", the name of the official site.
  For example: SITE_NAME="The Workshop's Safe"

The guide: https://github.com/ronael/secret-share/blob/main/docs/self-hosting.md`);
  });

  it("dit d'un réglage écrit de travers qu'il ne convient pas, et non qu'il manque", () => {
    expect(read({ SITE_CONTACT: "contact" }).problem).toContain("\nSITE_CONTACT ne convient pas : l'adresse e-mail où");
    expect(refused({ SITE_CONTACT: "contact", SITE_DOMAIN: " " })).toEqual(["SITE_DOMAIN", "SITE_CONTACT"]);
  });

  // « docker compose » passe une valeur vide pour une variable que personne n'a remplie.
  it.each(["SITE_NAME", "SITE_DOMAIN", "SITE_OPERATOR", "SITE_CONTACT"])("prend %s vide, ou fait d'espaces, pour un réglage qui manque", (key) => {
    for (const value of [undefined, "", "  "]) expect(read({ [key]: value }).problem, String(value)).toContain(`\n${key} manque : `);
  });

  it.each(["Read Once Secret", "read-once secret", "READONCESECRET", "Réad Once Sécret 2", "readoncesecret.com", "Read\u00a0Once\u00a0Secret (Dupont)"])("refuse le nom du site officiel : %s", (name) => {
    expect(refused({ SITE_NAME: name })).toEqual(["SITE_NAME"]);
    expect(refused({ SITE_OPERATOR: name })).toEqual(["SITE_OPERATOR"]);
  });

  it.each(["…", "🔒", "a".repeat(41), "Coffre\nsûr", "Coffre\u202egnirts", "Cof\u0000fre", "Cof\u200bfre"])("refuse un nom qui ne se lit pas : %j", (name) => {
    expect(refused({ SITE_NAME: name })).toEqual(["SITE_NAME"]);
  });

  it.each(["A", "Coffre 🔒", "a".repeat(40), "金庫", "Сейф", "L'Ô & Cie <Lyon>", "É".normalize("NFD")])("accepte tout nom qui se lit : %j", (name) => {
    expect(read({ SITE_NAME: name }).settings?.name).toBe(name);
  });

  it("retire les espaces autour d'une valeur", () => {
    expect(read({ SITE_NAME: "  Coffre ", SITE_DOMAIN: " secrets.exemple.fr " }).settings).toMatchObject({ name: "Coffre", domain: "secrets.exemple.fr" });
  });

  it.each([
    ["Secrets.Exemple.FR", "secrets.exemple.fr"],
    ["coffre-fort.été.fr", "coffre-fort.xn--t-9fab.fr"],
    ["localhost", "localhost"],
    ["192.168.1.20", "192.168.1.20"],
  ])("écrit %s comme le navigateur l'enverra", (domain, kept) => {
    expect(read({ SITE_DOMAIN: domain }).settings?.domain).toBe(kept);
  });

  it.each([
    "https://secrets.exemple.fr",
    "secrets.exemple.fr/",
    "secrets.exemple.fr:8443",
    "moi@secrets.exemple.fr",
    "secrets.exemple.fr?a",
    "secrets.exemple.fr#a",
    "secrets exemple.fr",
    "secrets.exemple.fr.",
    "%73ecrets.exemple.fr",
    "[::1]",
    "readoncesecret.com",
    "www.readoncesecret.com",
    "ReadOnceSecret.com",
  ])("refuse l'adresse %s", (domain) => {
    expect(refused({ SITE_DOMAIN: domain })).toEqual(["SITE_DOMAIN"]);
  });

  it("garde l'adresse d'un voisin dont le nom contient le nôtre", () => {
    expect(read({ SITE_DOMAIN: "notreadoncesecret.com" }).settings?.domain).toBe("notreadoncesecret.com");
  });

  it.each(["contact+abus@exemple.fr", "jean.o'neil@sous.exemple.fr"])("accepte l'adresse de contact %s", (contact) => {
    expect(read({ SITE_CONTACT: contact }).settings?.contact).toBe(contact);
  });

  it.each(["exemple.fr", "contact@", "@exemple.fr", "contact@exemple", "contact@exemple.fr?subject=a", "Contact <contact@exemple.fr>", "a@b@exemple.fr", "abuse@readoncesecret.com", `${"a".repeat(250)}@exemple.fr`])(
    "refuse l'adresse de contact %s",
    (contact) => {
      expect(refused({ SITE_CONTACT: contact })).toEqual(["SITE_CONTACT"]);
    },
  );

  it("mène aux mentions légales de qui tient le site, s'il en a", () => {
    expect(read({ SITE_LEGAL_URL: "https://exemple.fr/mentions légales" }).settings?.legalUrl).toBe("https://exemple.fr/mentions%20l%C3%A9gales");
    expect(read({ SITE_LEGAL_URL: "" }).settings?.legalUrl).toBeNull();
    // oxlint-disable-next-line sonarjs/no-clear-text-protocols -- une adresse en clair, pour vérifier qu'elle est refusée.
    for (const url of ["http://exemple.fr/", "exemple.fr/mentions", "javascript:alert(1)", "https://moi:secret@exemple.fr/", "https://"]) expect(refused({ SITE_LEGAL_URL: url }), url).toEqual(["SITE_LEGAL_URL"]);
    expect(read({ SITE_LEGAL_URL: "exemple.fr" }).problem).toContain("\nSITE_LEGAL_URL ne convient pas : l'adresse de ses propres mentions légales");
  });
});
