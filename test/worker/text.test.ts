import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { decryptText, deriveSecretKeys, encryptText, newMasterSecret } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { fromBase64Url, toBase64Url } from "../../src/shared/base64url";
import { TEXT_CIPHERTEXT_BYTES } from "../../src/shared/layout";
import { type CreatedResponse, isSecretId, newSecretId, type OpenResponse, type StatusResponse } from "../../src/shared/protocol";
import { afterAnswers } from "./after-answers";
import {
  breakStorage,
  call,
  confirmReceived,
  contents,
  createTextSecret,
  expireNow,
  inside,
  openSecret,
  postJson,
  randomToken,
  refuseWrites,
  replaceStorage,
  type StoredSecret,
  storedState,
  stubFor,
} from "./support";

const key = (id: string) => projectConfig.storage.textPrefix + id;
const status = (id: string) => call("/api/status", { id, origin: null });

/** Ce que cette réponse donne à lire, une fois déchiffré. */
async function textIn(answer: { json: () => unknown }, secret: StoredSecret): Promise<string> {
  const opened = answer.json() as OpenResponse;
  if (opened.kind !== "text") throw new Error("texte attendu");
  return decryptText(secret, fromBase64Url(opened.ciphertext));
}

describe("secret texte", () => {
  it("s'ouvre une seule fois, puis disparaît de R2", async () => {
    const secret = await createTextSecret("le code du portail : 4721");
    expect(await env.BLOBS.head(key(secret.id))).not.toBeNull();

    const page = randomToken();
    const first = await openSecret(secret.id, secret.token, page);
    expect(first.response.status).toBe(200);
    expect(first.response.headers.get("Cache-Control")).toBe("no-store");
    expect(await textIn(first, secret)).toBe("le code du portail : 4721");
    const second = await openSecret(secret.id, secret.token);
    expect(second.response.status).toBe(404);
    expect(second.json()).toEqual({ error: "gone", reason: "opened" });

    expect((await confirmReceived(secret.id, page)).json()).toEqual({ erased: true });
    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
    expect((await openSecret(secret.id, secret.token, page)).json()).toEqual({ error: "gone", reason: "opened" });
  });

  it("se redonne à la page qui l'a ouvert, et à elle seule, tant qu'elle ne l'a pas confirmé", async () => {
    const secret = await createTextSecret("réponse perdue en route");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    expect(await textIn(await openSecret(secret.id, secret.token, page), secret)).toBe("réponse perdue en route");
    // Il part avec la réponse : cette page n'a rien à télécharger, et n'a rien perdu non plus.
    expect((await call("/api/download", { id: secret.id, headers: { Authorization: `Bearer ${page}` } })).json()).toEqual({ error: "gone" });
    // Une autre page, même munie du lien, ni ne le lit, ni ne l'efface.
    const other = randomToken();
    expect((await openSecret(secret.id, secret.token, other)).json()).toEqual({ error: "gone", reason: "opened" });
    expect((await confirmReceived(secret.id, other)).json()).toEqual({ erased: false });
    expect((await status(secret.id)).json()).toEqual({ state: "gone", reason: "opened" });
    expect((await openSecret(secret.id, secret.token, page)).response.status).toBe(200);
  });

  it("ne laisse pas la page qui l'a lu faire passer sa lecture pour trop d'essais", async () => {
    const secret = await createTextSecret("intercepté");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    for (const attemptsLeft of [4, 3, 2, 1, 0]) {
      expect((await openSecret(secret.id, randomToken(), page)).json()).toEqual({ error: "bad-token", attemptsLeft });
      // Le destinataire, lui, lit toujours que quelqu'un l'a ouvert avant lui.
      expect((await status(secret.id)).json()).toEqual({ state: "gone", reason: "opened" });
      expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "opened" });
    }
  });

  it("ne laisse que cinq essais à qui rouvre l'onglet d'une autre personne, qui garde de quoi redemander", async () => {
    const secret = await createTextSecret("ouvert sur un ordinateur partagé");
    const page = randomToken();
    // Une erreur avant de l'ouvrir ne compte plus ensuite : la page a montré qu'elle connaît la phrase.
    for (const attemptsLeft of [4, 3, 2, 1]) expect((await openSecret(secret.id, randomToken(), page)).json()).toEqual({ error: "bad-token", attemptsLeft });
    await openSecret(secret.id, secret.token, page);
    // Une phrase retapée de travers après une coupure ne coûte pas le secret…
    for (const attemptsLeft of [4, 3, 2, 1]) expect((await openSecret(secret.id, randomToken(), page)).json()).toEqual({ error: "bad-token", attemptsLeft });
    expect((await openSecret(secret.id, secret.token, page)).response.status).toBe(200);
    // … mais la relire ne rend pas d'essais : au cinquième, le contenu s'efface.
    expect((await openSecret(secret.id, randomToken(), page)).json()).toEqual({ error: "bad-token", attemptsLeft: 0 });
    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
    expect((await openSecret(secret.id, secret.token, page)).json()).toEqual({ error: "gone", reason: "opened" });
  });

  it("laisse 15 minutes pour le recevoir, même ouvert juste avant son échéance", async () => {
    const secret = await createTextSecret("de justesse");
    await expireNow(secret.id, Date.now() + 5_000);
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    const { alarm } = await runInDurableObject(stubFor(secret.id), async (_instance, { storage }) => ({ alarm: await storage.getAlarm() }));
    expect(Math.round(((alarm ?? 0) - Date.now()) / 1000)).toBe(15 * 60);
  });

  it("ne gagne pas de temps quand la page le redemande : ce délai court depuis l'ouverture", async () => {
    const secret = await createTextSecret("rechargé sans fin");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    // Il reste une minute, la page se recharge : il en reste toujours une.
    await expireNow(secret.id, Date.now() + 60_000);
    const before = await contents(secret.id);
    expect((await openSecret(secret.id, secret.token, page)).response.status).toBe(200);
    expect(await contents(secret.id)).toEqual(before);
  });

  it("s'efface à la fin de ce délai, et ne dit qu'à cette page que personne d'autre ne l'a lu", async () => {
    const secret = await createTextSecret("jamais confirmé");
    const page = randomToken();
    await openSecret(secret.id, secret.token, page);
    await expireNow(secret.id);
    // Même si l'alarme tarde, il ne se lit plus.
    expect((await openSecret(secret.id, secret.token, page)).json()).toEqual({ error: "gone", reason: "unreceived" });
    await afterAnswers.done();
    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "opened" });

    const left = await createTextSecret("jamais confirmé non plus");
    await openSecret(left.id, left.token, page);
    await expireNow(left.id);
    expect(await runDurableObjectAlarm(stubFor(left.id))).toBe(true);
    expect(await env.BLOBS.head(key(left.id))).toBeNull();
    expect((await openSecret(left.id, left.token, page)).json()).toEqual({ error: "gone", reason: "unreceived" });
    // Reçu de justesse, confirmé trop tard : à cette page seule, il est vrai de dire que c'est déjà effacé.
    expect((await confirmReceived(left.id, page)).json()).toEqual({ erased: true });
    expect((await confirmReceived(left.id, randomToken())).json()).toEqual({ erased: false });
  });

  it("refuse une demande mal formée sans rien coûter au secret", async () => {
    const secret = await createTextSecret("intact");
    const valid = { token: secret.token, readerToken: randomToken() };
    const { id } = secret;
    for (const invalid of [{}, { ...valid, token: "court" }, { token: secret.token }, { ...valid, readerToken: "court" }, { ...valid, readerToken: 1 }]) {
      expect((await postJson("/api/open", invalid, { id })).response.status).toBe(400);
    }
    expect((await postJson("/api/received", {}, { id })).response.status).toBe(400);
    expect((await postJson("/api/open", valid, { id })).response.status).toBe(200);
  });

  it("reste intact si R2 ne répond pas au moment de l'ouvrir", async () => {
    const secret = await createTextSecret("toujours scellé");
    const before = await contents(secret.id);
    await breakStorage(secret.id, "get");
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(503);
    // Pas un essai de moins : le jeton était bon.
    expect(await contents(secret.id)).toEqual(before);
    await breakStorage(secret.id);
    expect(await textIn(await openSecret(secret.id, secret.token), secret)).toBe("toujours scellé");
  });

  it("refuse pareil le bon jeton et un faux quand l'objet ne peut plus rien écrire, sans même lire R2", async () => {
    // Un essai que rien n'a compté se recommencerait sans fin : ni la réponse, ni le temps que prend R2 ne doivent dire lequel était bon.
    const secret = await createTextSecret("compté, ou refusé");
    let reads = 0;
    await replaceStorage(secret.id, {
      get(name: string) {
        reads += 1;
        return env.BLOBS.get(name);
      },
    });
    const allowWrites = await refuseWrites(secret.id);
    for (const token of [randomToken(), secret.token]) {
      const refused = await openSecret(secret.id, token);
      expect([refused.response.status, refused.json()]).toEqual([503, { error: "unavailable" }]);
    }
    expect(reads).toBe(0);
    allowWrites();
    expect((await openSecret(secret.id, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: 4 });
    expect(await textIn(await openSecret(secret.id, secret.token), secret)).toBe("compté, ou refusé");
  });

  it("ne se donne plus si l'échéance passe pendant que R2 répond", async () => {
    const secret = await createTextSecret("une seconde trop tard");
    const { BLOBS } = env;
    await replaceStorage(secret.id, {
      async get(name: string) {
        await expireNow(secret.id);
        return BLOBS.get(name);
      },
      delete: (name: string) => BLOBS.delete(name),
    });
    // Entre-temps, l'expéditeur a pu lire « expiré sans avoir été lu » : cela doit rester vrai.
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "expired" });
    await afterAnswers.done();
    expect(await BLOBS.head(key(secret.id))).toBeNull();
  });

  it.each([
    ["R2 le range après que l'alarme a tout effacé", async (id: string, put: () => Promise<R2Object | null>) => {
      await expireNow(id);
      expect(await runDurableObjectAlarm(stubFor(id))).toBe(true);
      return put();
    }],
    ["l'alarme l'efface sans pouvoir l'écrire, juste après que R2 l'a rangé", async (id: string, put: () => Promise<R2Object | null>) => {
      const stored = await put();
      await expireNow(id);
      const allowWrites = await refuseWrites(id);
      await expect(runDurableObjectAlarm(stubFor(id))).rejects.toThrow("quota épuisé");
      allowWrites();
      return stored;
    }],
  ])("n'est pas dit créé, et ne laisse rien dans R2, si l'échéance de sa création passe et que %s", async (_, store) => {
    const id = newSecretId();
    const { BLOBS } = env;
    await replaceStorage(id, {
      put: (name: string, value: Uint8Array) => store(id, () => BLOBS.put(name, value)),
      delete: (name: string) => BLOBS.delete(name),
    });
    const { tokenHash } = await deriveSecretKeys(newMasterSecret());
    expect(await stubFor(id).createText({ id, tokenHash, followHash: null, ttlSeconds: 3600, ciphertext: new Uint8Array(TEXT_CIPHERTEXT_BYTES) })).toEqual({ status: "conflict" });
    expect([await storedState(id), await BLOBS.head(key(id))]).toEqual(["gone", null]);
  });

  it("renvoie l'identifiant du secret et l'échéance demandée", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const before = Date.now();
    const { response, json } = await postJson("/api/new/text", {
      tokenHash: keys.tokenHash,
      ttlSeconds: 7 * 24 * 3600,
      ciphertext: toBase64Url(await encryptText(keys, "x")),
    });
    expect(response.status).toBe(201);
    const { id, expiresAt } = json() as CreatedResponse;
    expect(isSecretId(id)).toBe(true);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 7 * 24 * 3600 * 1000);
    expect(expiresAt).toBeLessThan(before + 7 * 24 * 3600 * 1000 + 60_000);
  });

  it("se détruit après cinq jetons faux, même si le bon arrive ensuite", async () => {
    const secret = await createTextSecret("à protéger");
    for (const attemptsLeft of [4, 3, 2, 1, 0]) {
      const wrong = await openSecret(secret.id, randomToken());
      expect(wrong.response.status).toBe(403);
      expect(wrong.json()).toEqual({ error: "bad-token", attemptsLeft });
    }
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "attempts" });
    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
  });

  it("compte un à un des jetons faux arrivés ensemble, et le bon arrive alors trop tard", async () => {
    const secret = await createTextSecret("deviné à plusieurs");
    const guesses = await inside(secret.id, (box) => Promise.all(Array.from({ length: 20 }, () => box.open(randomToken(), randomToken()))));
    const left = guesses.flatMap((guess) => (guess.status === "bad-token" ? [Number(guess.attemptsLeft)] : []));
    expect(left.toSorted((a, b) => b - a)).toEqual([4, 3, 2, 1, 0]);
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "attempts" });
  });

  it("ne compte qu'une fois un jeton faux que la même page redonne : la réponse s'était perdue en route", async () => {
    const secret = await createTextSecret("une seule faute de frappe");
    const [page, wrong] = [randomToken(), randomToken()];
    const answers = await inside(secret.id, (box) => Promise.all(Array.from({ length: 6 }, () => box.open(wrong, page))));
    expect(answers).toEqual(Array.from({ length: 6 }, () => ({ status: "bad-token", attemptsLeft: 4 })));
    expect((await openSecret(secret.id, randomToken(), page)).json()).toEqual({ error: "bad-token", attemptsLeft: 3 });
    // Ni une autre erreur entre-temps, ni un redémarrage de l'objet n'en refont un essai.
    await evictDurableObject(stubFor(secret.id));
    expect((await openSecret(secret.id, wrong, page)).json()).toEqual({ error: "bad-token", attemptsLeft: 3 });
    // Venu d'une autre page, rien ne dit que c'est la même personne : il compte.
    for (const attemptsLeft of [2, 1, 0]) expect((await openSecret(secret.id, wrong)).json()).toEqual({ error: "bad-token", attemptsLeft });
    expect((await openSecret(secret.id, wrong, page)).json()).toEqual({ error: "gone", reason: "attempts" });
  });

  it("ne le compte qu'une fois non plus quand cette page l'a déjà ouvert, et redonne sa phrase après une coupure", async () => {
    const secret = await createTextSecret("ouvert, puis retapé de travers");
    const [page, wrong] = [randomToken(), randomToken()];
    await openSecret(secret.id, wrong, page);
    await openSecret(secret.id, secret.token, page);
    // Ouvrir a rendu cinq essais : l'erreur d'avant n'est plus comptée, donc elle compte si elle revient, une fois.
    for (let time = 0; time < 6; time++) expect((await openSecret(secret.id, wrong, page)).json()).toEqual({ error: "bad-token", attemptsLeft: 4 });
    expect(await textIn(await openSecret(secret.id, secret.token, page), secret)).toBe("ouvert, puis retapé de travers");
  });

  it("reste à la page qui l'ouvre, même si un jeton faux était parti juste avant", async () => {
    const secret = await createTextSecret("ouvert pendant un essai faux");
    const answers = await inside(secret.id, (box) => Promise.all([box.open(randomToken(), randomToken()), box.open(secret.token, randomToken())]));
    expect(answers).toMatchObject([{ status: "bad-token", attemptsLeft: 4 }, { status: "text" }]);
    // Compter cet essai ne remet pas le secret à ouvrir : une autre page l'obtiendrait à son tour.
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "opened" });
  });

  it("est effacé à l'échéance par l'alarme", async () => {
    const secret = await createTextSecret("éphémère");
    await expireNow(secret.id);
    expect(await runDurableObjectAlarm(stubFor(secret.id))).toBe(true);
    expect(await storedState(secret.id)).toBe("gone");
    expect(await env.BLOBS.head(key(secret.id))).toBeNull();
    // Le destinataire saura qu'il a expiré sans être lu : pas de fausse alerte.
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone", reason: "expired" });
  });

  it("ne laisse jamais un vieux lien resservir, même une fois sa trace effacée", async () => {
    const secret = await createTextSecret("l'original");
    // Quelqu'un a gardé le lien : il en connaît la clé et l'identifiant, et dépose autre chose.
    const reuse = async () => {
      const { response, json } = await postJson("/api/new/text", {
        id: secret.id,
        tokenHash: secret.tokenHash,
        ttlSeconds: 3600,
        ciphertext: toBase64Url(await encryptText(secret, "piégé")),
      });
      expect(response.status).toBe(201);
      return (json() as CreatedResponse).id;
    };

    const whileWaiting = await reuse();
    const page = randomToken();
    expect(await textIn(await openSecret(secret.id, secret.token, page), secret)).toBe("l'original");
    await confirmReceived(secret.id, page);

    const onceOpened = await reuse();
    expect((await status(secret.id)).json()).toEqual({ state: "gone", reason: "opened" });

    await expireNow(secret.id);
    expect(await runDurableObjectAlarm(stubFor(secret.id))).toBe(true);
    const onceForgotten = await reuse();
    expect((await status(secret.id)).json()).toEqual({ state: "gone" });
    expect((await openSecret(secret.id, secret.token)).json()).toEqual({ error: "gone" });
    // Chaque dépôt a reçu sa propre adresse, à faire connaître par un nouveau lien.
    expect(new Set([secret.id, whileWaiting, onceOpened, onceForgotten]).size).toBe(4);
  });

  it("ne remplace pas un secret, même si le hasard donnait deux fois la même adresse", async () => {
    const secret = await createTextSecret("premier");
    const second = { id: secret.id, tokenHash: randomToken(), followHash: null, ttlSeconds: 3600, ciphertext: new Uint8Array(TEXT_CIPHERTEXT_BYTES) };
    expect(await stubFor(secret.id).createText(second)).toEqual({ status: "conflict" });
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
    expect(await stubFor(secret.id).createText(second)).toEqual({ status: "conflict" });
  });

  it("refuse les demandes de création invalides", async () => {
    const keys = await deriveSecretKeys(newMasterSecret());
    const valid = {
      tokenHash: keys.tokenHash,
      ttlSeconds: 3600,
      ciphertext: toBase64Url(await encryptText(keys, "x")),
    };
    // Une empreinte écrite autrement que le serveur ne l'écrirait : le secret ne s'ouvrirait jamais.
    const otherSpelling = `${"A".repeat(42)}B`;
    for (const invalid of [
      { ...valid, tokenHash: "pas-un-jeton" },
      { ...valid, tokenHash: otherSpelling },
      { ...valid, ttlSeconds: 60 },
      { ...valid, ciphertext: "a+b/" },
      { ...valid, ciphertext: toBase64Url(new Uint8Array(100)) },
    ]) {
      expect((await postJson("/api/new/text", invalid)).response.status).toBe(400);
    }
    // Rien n'a été créé : la demande valide passe ensuite.
    expect((await postJson("/api/new/text", valid)).response.status).toBe(201);
  });
});

describe("état d'un secret avant ouverture", () => {
  it("dit qu'un texte attend, avec son échéance, sans rien consommer", async () => {
    const before = Date.now();
    const secret = await createTextSecret("toujours là");
    const stored = await contents(secret.id);
    for (let check = 0; check < 3; check++) {
      const { response, json } = await status(secret.id);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const body = json() as StatusResponse;
      if (body.state !== "sealed") throw new Error("secret scellé attendu");
      expect(body.kind).toBe("text");
      expect(body.size).toBeNull();
      expect(body.expiresAt).toBeGreaterThanOrEqual(before + 3600 * 1000);
    }
    // Les vérifications n'ont rien écrit, ni rien coûté : le secret s'ouvre, puis disparaît.
    expect(await contents(secret.id)).toEqual(stored);
    expect((await openSecret(secret.id, secret.token)).response.status).toBe(200);
    // Une question, pas une action : toujours 200, l'état est dans la réponse.
    const after = await status(secret.id);
    expect(after.response.status).toBe(200);
    expect(after.json()).toEqual({ state: "gone", reason: "opened" });
  });

  it("ne connaît ni un identifiant inconnu, ni un secret expiré", async () => {
    expect((await status(newSecretId())).json()).toEqual({ state: "gone" });
    const secret = await createTextSecret("bientôt périmé");
    await expireNow(secret.id);
    expect((await status(secret.id)).json()).toEqual({ state: "gone", reason: "expired" });
    // Échu, il n'a plus rien à perdre : cette question l'a effacé, sans attendre l'alarme.
    expect(await storedState(secret.id)).toBe("gone");
  });

  it("ne rend pas d'essai à une phrase de passe refusée", async () => {
    const secret = await createTextSecret("compté");
    await openSecret(secret.id, randomToken());
    await status(secret.id);
    expect((await openSecret(secret.id, randomToken())).json()).toEqual({ error: "bad-token", attemptsLeft: 3 });
  });
});
