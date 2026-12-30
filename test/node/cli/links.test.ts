import { describe, expect, it } from "vitest";
import { looksLikeLink, parseGivenLink, secureOrigin } from "../../../src/cli/links";
import { buildFollowLink, buildLink, buildOwnerLink, buildRequestLink, newFollowToken, newMasterSecret, newRequest } from "../../../src/crypto";
import { newSecretId } from "../../../src/shared/protocol";

const ORIGIN = "https://pli.exemple";
const id = newSecretId();
const master = newMasterSecret();
const { token } = await newFollowToken();
const link = buildLink(ORIGIN, { id, master, hasPassphrase: true });
const follow = buildFollowLink(ORIGIN, { id, token });
const { requestKey, ownerKey } = await newRequest();
const request = buildRequestLink(ORIGIN, { id, requestKey });
const owner = buildOwnerLink(ORIGIN, { id, ownerKey });
const LINKS = [
  ["secret", link],
  ["follow", follow],
  ["request", request],
  ["owner", owner],
] as const;

describe("lien donné au terminal", () => {
  it("reconnaît les quatre sortes de liens", () => {
    expect(parseGivenLink(link)).toEqual({ kind: "secret", origin: ORIGIN, link: { id, master, hasPassphrase: true } });
    expect(parseGivenLink(follow)).toEqual({ kind: "follow", origin: ORIGIN, link: { id, token } });
    expect(parseGivenLink(request)).toEqual({ kind: "request", origin: ORIGIN, link: { id, requestKey } });
    expect(parseGivenLink(owner)).toEqual({ kind: "owner", origin: ORIGIN, link: { id, ownerKey } });
  });

  it.each([
    ["une fin de ligne", (given: string) => `  ${given}\r\n`],
    ["des chevrons", (given: string) => `<${given}>`],
    ["les apostrophes que garde cmd.exe", (given: string) => `'${given}'`],
    ["un « # » récrit en « %23 »", (given: string) => given.replaceAll("#", "%23")],
  ])("le lit malgré %s", (_, alter) => {
    for (const [kind, given] of LINKS) {
      expect(parseGivenLink(alter(given))).toEqual(parseGivenLink(given));
      expect(parseGivenLink(alter(given)).kind).toBe(kind);
      expect(looksLikeLink(alter(given))).toBe(true);
    }
  });

  it("ne prend pour un lien ni un nom de fichier, ni un mot de passe", () => {
    for (const given of ["a.pdf", "hunter2", "./https:/a", "httpsecret", ""]) expect(looksLikeLink(given), given).toBe(false);
  });

  it.each(LINKS)("voit qu'il est abîmé, sans rien demander au serveur, et ce que c'était (%s)", (kind, given) => {
    expect(parseGivenLink(given.slice(0, -1))).toEqual({ kind: "damaged", as: kind });
  });

  it("dit d'une autre adresse qu'elle n'est pas le lien d'un secret", () => {
    const damaged = { kind: "damaged", as: "secret" };
    expect(parseGivenLink(link.replace(".p.", "."))).toEqual(damaged);
    expect(parseGivenLink(`${ORIGIN}/`)).toEqual(damaged);
    expect(parseGivenLink("n'importe quoi")).toEqual(damaged);
    // Emballé par une messagerie qui vérifie les liens : il faut celui du message d'origine.
    expect(parseGivenLink(`https://verifie.exemple/?url=${encodeURIComponent(link)}&source=mail`)).toEqual(damaged);
  });

  it("ne devine pas un format plus récent", () => {
    for (const letter of ["v", "s", "d", "r"]) expect(parseGivenLink(`${ORIGIN}/#${letter}2.abc`)).toEqual({ kind: "newer" });
  });

  it("refuse une adresse en clair, sauf sur cet ordinateur", () => {
    for (const [, given] of LINKS) expect(parseGivenLink(given.replace("https:", "http:"))).toEqual({ kind: "insecure" });
    expect(parseGivenLink(link.replace(ORIGIN, "http://localhost:8787"))).toMatchObject({ origin: "http://localhost:8787" });
    // Une adresse qui se déguise en une autre est lue pour ce qu'elle est.
    expect(parseGivenLink(link.replace(ORIGIN, "https://pli.exemple@ailleurs.exemple"))).toMatchObject({ origin: "https://ailleurs.exemple" });
  });
});

it("ne se sert d'une instance qu'à une adresse sûre et entière", () => {
  expect(secureOrigin("https://pli.exemple/fr?a=b")).toBe(ORIGIN);
  expect(secureOrigin("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
  expect(secureOrigin("http://[::1]:8787/")).toBe("http://[::1]:8787");
  for (const refused of ["pli.example", "http://pli.example", "http://localhost.example", "ftp://pli.example", ""]) {
    expect(secureOrigin(refused), refused).toBeNull();
  }
  // Un réseau local n'est pas cet ordinateur : d'autres y écoutent. Et « 10. » commence aussi un nom public.
  for (const host of ["192.168.1.10:8787", "10.0.0.1", "10.pli.example", "nas.local", "[fe80::1]"]) {
    expect(secureOrigin(`http://${host}`), host).toBeNull();
  }
  // Sans « // », c'est peut-être un fichier : « send * » en prendrait le nom, « --site=https:pli.example », pour l'option.
  for (const fileName of ["https:pli.example", "https:pli.example?.pdf", "https:\\\\pli.example"]) expect(secureOrigin(fileName), fileName).toBeNull();
});
