/** Ce que copie le bouton au bout de chaque ligne d'un secret ouvert, et les textes qui n'en ont pas. */
import { describe, expect, it } from "vitest";
import { secretLines } from "../../src/client/features/open/secret-lines";

/** Une ligne, dans un secret qui en a deux. */
const read = (line: string) => secretLines(`${line}\nautre`)?.[0];

/** Ce que copie chaque bouton ; une ligne vide n'en a pas. */
const copies = (text: string) => secretLines(text)?.flatMap(({ value }) => (value === "" ? [] : [value]));

describe("lignes d'un secret ouvert", () => {
  it("prend la valeur seule derrière une étiquette, et la ligne entière sinon", () => {
    const text = "Bonjour Camille, voici tes accès\n\nAdresse : https://intranet.exemple.fr\nIdentifiant : camille\nMot de passe : 7h-Cerise-Lilas-42\n\nÀ lundi !";
    expect(copies(text)).toEqual(["Bonjour Camille, voici tes accès", "https://intranet.exemple.fr", "camille", "7h-Cerise-Lilas-42", "À lundi !"]);
    expect(copies("camille@exemple.fr\n7h-Cerise-Lilas-42")).toEqual(["camille@exemple.fr", "7h-Cerise-Lilas-42"]);
  });

  it.each([
    ["Password: 7h-Cherry-Lilac-42", "Password", "7h-Cherry-Lilac-42"],
    ["Password:\tabc", "Password", "abc"],
    ["Mot de passe\u00a0: 7h-Cerise", "Mot de passe", "7h-Cerise"],
    ["Login        :  camille  ", "Login", "camille"],
    ["Clé WPA2 : 9f:4c:aa:71:0b:e2", "Clé WPA2", "9f:4c:aa:71:0b:e2"],
    ["2FA code: 482 193", "2FA code", "482 193"],
    ["N° de client : 0049 12", "N° de client", "0049 12"],
    ["Nom d’utilisateur : camille", "Nom d’utilisateur", "camille"],
    ["Mot de passe (Wi-Fi) : 42Lilas!", "Mot de passe (Wi-Fi)", "42Lilas!"],
    ["DB_PASSWORD: 7h-Cerise", "DB_PASSWORD", "7h-Cerise"],
    ["Heure : 18:30", "Heure", "18:30"],
    ["- Identifiant : camille", "Identifiant", "camille"],
    ["2. Code : 4821", "Code", "4821"],
    ["🔑 Mot de passe : 🍒-Lilas", "Mot de passe", "🍒-Lilas"],
    ["اسم المستخدم: camille", "اسم المستخدم", "camille"],
    ["סיסמה: 7h-דובדבן-42", "סיסמה", "7h-דובדבן-42"],
  ])("lit l'étiquette de %j", (line, label, value) => {
    expect(read(line)).toMatchObject({ label, value });
  });

  it.each([
    // Une adresse, une heure, un chemin
    "https://intranet.exemple.fr",
    "https://intranet.exemple.fr:8443/lilas",
    "18:30",
    "Rendez-vous à 18:30",
    "Rendez-vous à 18 : 30",
    "C:\\Users\\camille",
    "fe80::1",
    // Un mot de passe, ou un identifiant suivi du sien
    "7h:Cerise:Lilas",
    "7h-Cerise: Lilas",
    "camille:7h-Cerise",
    "camille@exemple.fr : 7h-Cerise",
    // On ne sait pas où commence la valeur, ni où elle finit
    "Mot de passe:7h-Cerise",
    "Mot de passe : ",
    "Identifiant : camille / Mot de passe : 7h-Cerise",
    '"password": "7h-Cerise"',
    "4821 : porte du bas",
    "Le code de la porte du bas, celle qui donne sur la cour : 4821",
  ])("prend %j en entier", (line) => {
    expect(read(line)).toMatchObject({ label: null, value: line.trimEnd() });
  });

  it("redonne chaque ligne telle quelle, mise bout à bout", () => {
    const text = "Identifiant :  camille \r\n   \n\n7h-Cerise\t\n🍒 : x\n";
    expect(secretLines(text)?.map(({ before, value, after }) => before + value + after).join("\n")).toBe(text);
  });

  it("écrit de droite à gauche une ligne qui commence en arabe ou en hébreu", () => {
    const lines = secretLines("العنوان: https://intranet.example.com\n🔑 סיסמה: 7h\n٤٨٢١ camille\ncamille : كرز");
    expect(lines?.map(({ rightToLeft }) => rightToLeft)).toEqual([true, true, false, false]);
  });

  it.each([
    ["une seule ligne", "\nMot de passe : 7h-Cerise\n\n"],
    ["une clé SSH", "Voici la clé :\n-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----"],
    ["une clé PuTTY", "PuTTY-User-Key-File-3: ssh-ed25519\nEncryption: none\nComment: camille"],
    ["du code", "services:\n  web:\n    image: exemple/site:1.4\n    ports:\n      - 8080:80"],
    ["une lettre", `Chère Camille,\n\n${"Je t'écris avant de partir, parce qu'il y a des choses à te dire. ".repeat(4)}\n\nPapa`],
  ])("laisse d'un bloc %s", (_, text) => {
    expect(secretLines(text)).toBeNull();
  });

  it("va jusqu'à seize codes de secours, pas au-delà", () => {
    const codes = Array.from({ length: 17 }, (_, index) => `4821-${1000 + index}`);
    expect(copies(codes.slice(0, 16).join("\n\n"))).toEqual(codes.slice(0, 16));
    expect(secretLines(codes.join("\n"))).toBeNull();
  });
});
