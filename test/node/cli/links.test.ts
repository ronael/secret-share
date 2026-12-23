import { describe, expect, it } from "vitest";
import { parseGivenLink, secureOrigin } from "../../../src/cli/links";
import { buildFollowLink, buildLink, newFollowToken, newMasterSecret } from "../../../src/crypto";
import { newSecretId } from "../../../src/shared/protocol";

const ORIGIN = "https://pli.exemple";
const id = newSecretId();
const master = newMasterSecret();
const { token } = await newFollowToken();
const link = buildLink(ORIGIN, { id, master, hasPassphrase: true });
const follow = buildFollowLink(ORIGIN, { id, token });

describe("lien donné au terminal", () => {
  it("reconnaît celui d'un secret et celui de son suivi", () => {
    expect(parseGivenLink(link)).toEqual({ kind: "secret", origin: ORIGIN, link: { id, master, hasPassphrase: true } });
    expect(parseGivenLink(follow)).toEqual({ kind: "follow", origin: ORIGIN, link: { id, token } });
  });

  it.each([
    ["une fin de ligne", (given: string) => `  ${given}\r\n`],
    ["des chevrons", (given: string) => `<${given}>`],
    ["les apostrophes que garde cmd.exe", (given: string) => `'${given}'`],
    ["un « # » récrit en « %23 »", (given: string) => given.replace("#", "%23")],
  ])("le lit malgré %s", (_, alter) => {
    expect(parseGivenLink(alter(link))).toEqual(parseGivenLink(link));
    expect(parseGivenLink(alter(follow))).toEqual(parseGivenLink(follow));
  });

  it("voit qu'il est abîmé, sans rien demander au serveur", () => {
    const damaged = { kind: "damaged", follow: false };
    expect(parseGivenLink(link.slice(0, -1))).toEqual(damaged);
    expect(parseGivenLink(link.replace(".p.", "."))).toEqual(damaged);
    expect(parseGivenLink(`${ORIGIN}/`)).toEqual(damaged);
    expect(parseGivenLink("n'importe quoi")).toEqual(damaged);
    expect(parseGivenLink(follow.slice(0, -1))).toEqual({ kind: "damaged", follow: true });
    // Emballé par une messagerie qui vérifie les liens : il faut celui du message d'origine.
    expect(parseGivenLink(`https://verifie.exemple/?url=${encodeURIComponent(link)}&source=mail`)).toEqual(damaged);
  });

  it("ne devine pas un format plus récent", () => {
    expect(parseGivenLink(`${ORIGIN}/#v2.abc`)).toEqual({ kind: "newer" });
  });

  it("refuse une adresse en clair, sauf sur cet ordinateur", () => {
    expect(parseGivenLink(link.replace("https:", "http:"))).toEqual({ kind: "insecure" });
    expect(parseGivenLink(follow.replace("https:", "http:"))).toEqual({ kind: "insecure" });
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
});
