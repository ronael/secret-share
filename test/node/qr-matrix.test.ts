/** Le QR code du lien, comparé à celui que dessine un autre programme. */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildLink } from "../../src/crypto";
import { qrMatrix } from "../../src/client/design-system/qr-matrix";
import { projectConfig } from "../../src/project/config";
import { newSecretId } from "../../src/shared/protocol";

const LINK = "https://readoncesecret.com/#v1.k3J9xQ2mTz7LbVw0RfYc4A.Xy7Zp2QmN8vKc4RtL0sWb9HdJ6fGa1EuTo3iPq5yVxM";
const filler = (length: number) => "un lien, une lecture. ".repeat(10).slice(0, length);

function fingerprint(rows: readonly string[] | null): string {
  return createHash("sha256").update(rows?.join("\n") ?? "").digest("hex").slice(0, 24);
}

describe("QR code", () => {
  // Les empreintes viennent de CoreImage (macOS 27, CIQRCodeGenerator, correction « M »), une rangée
  // par ligne. Chaque texte remplit sa version à l'octet près ; les deux derniers laissent du vide.
  it.each([
    [21, filler(14), "62e02161042e1c518d0e3e28"],
    [25, filler(26), "e408bbaab8800148c9cfe2c5"],
    [29, filler(42), "16968aae23b5e2736d389b6c"],
    [33, filler(62), "cc248ce9b52932664e1b2d12"],
    [37, filler(84), "c0a2bbe3e48dd7c8fbfe6c2c"],
    [41, filler(106), "7a36d49e6e65e0d9ed802bee"],
    [45, filler(122), "cf4573f08e77a3a91df9257b"],
    [49, filler(152), "a9fc105e3c55d80d716ca80f"],
    [53, filler(180), "6bc68f075122b1ca0bf7ce70"],
    [21, filler(3), "0c3872f05e2d53e9512a9d48"],
    [41, LINK, "584a3fb8652d625e824c1933"],
  ])("dessine, sur %i cases de côté, la même grille que CoreImage", (side, text, expected) => {
    const rows = qrMatrix(text);
    expect(rows).toHaveLength(side);
    expect(fingerprint(rows)).toBe(expected);
  });

  it("compte des octets, pas des caractères, et refuse ce qui ne tient pas", () => {
    expect(qrMatrix("é".repeat(90))).toHaveLength(53);
    expect(qrMatrix("é".repeat(91))).toBeNull();
  });

  it("tient le lien le plus long que crée ce site", () => {
    const link = buildLink(`https://${projectConfig.domain}`, { id: newSecretId(), master: new Uint8Array(32), hasPassphrase: true });
    expect(qrMatrix(link)).not.toBeNull();
  });
});
