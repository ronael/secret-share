/**
 * Un lien, une lecture. La page d'accueil renvoie à ce test, joué à chaque changement du
 * code dans le moteur de Cloudflare, celui qui sert le site.
 *
 * One link, one read. The home page links to this test: twenty visitors open the same
 * secret at the same moment, and only one of them gets it.
 */
import { describe, expect, it } from "vitest";
import { createTextSecret, openSecret } from "./support";

describe("une seule lecture", () => {
  it("ne donne le secret qu'à un seul de vingt visiteurs arrivés au même instant", async () => {
    const secret = await createTextSecret("une seule lecture");
    const answers = await Promise.all(Array.from({ length: 20 }, () => openSecret(secret.id, secret.token)));

    const readers = answers.filter(({ response }) => response.status === 200);
    const refused = answers.filter(({ response }) => response.status === 404);
    expect(readers).toHaveLength(1);
    expect(refused).toHaveLength(19);
    for (const { json } of refused) expect(json()).toEqual({ error: "gone", reason: "opened" });
  });
});
