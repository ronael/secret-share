/**
 * L'entrée du tableau de bord : une passkey, et rien d'autre. Un lien la crée, une fois ; elle seule
 * ouvre ensuite, et ce qu'elle a signé ne resservira pas à qui l'aurait vu passer.
 */
import { runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dashboardPaths, totalsPath } from "../../src/dashboard/protocol";
import { Doorkeeper } from "../../src/dashboard/worker/doorkeeper";
import { Operations } from "../../src/worker/operations";
import { ask, type Asked, cookieOf, creationOf, door, files, forgetEverything, type Link, movedIn, newLink, post, signatureOf } from "./dashboard-support";
import { SoftPasskey } from "./soft-passkey";
import { footprint, LOCAL, NOTHING, randomToken, REMOTE } from "./support";

const MINUTE = 60_000;
const WEEK = 7 * 24 * 60 * MINUTE;

const statusOf = async (response: Promise<Response>) => (await response).status;

/** La porte telle que la page la trouve, et si les chiffres suivent. */
async function view(asked: Asked = {}): Promise<string> {
  const written = /data-door="(\w+)"/.exec(await (await ask("/", asked)).text())?.[1];
  const totals = await statusOf(ask(totalsPath(1), asked));
  return `${written} ${totals}`;
}
const OPEN = "open 200";
const CLOSED = "closed 401";

const askToCreate = ({ code, setup }: Link) => statusOf(post(dashboardPaths.challenge, { code }, { setup }));

beforeEach(async () => {
  await forgetEverything();
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

/**
 * Ce que répond le tableau à une demande seule, et quand une autre passe en entier pendant l'un de ses calculs :
 * le premier, puis le suivant, jusqu'au dernier. `meet` prépare les deux, toutes neuves à chaque fois.
 */
async function answersTo(meet: () => Promise<{ slow: () => Promise<number>; fast: () => Promise<unknown> }>): Promise<{ alone: number; overtaken: Set<number> }> {
  const { subtle } = crypto;
  const overtaken = new Set<number>();
  for (let nth = 1; ; nth++) {
    const { slow, fast } = await meet();
    let calculations = 0;
    const meanwhile = async (calculated: Promise<unknown>) => {
      calculations += 1;
      if (calculations === nth) await fast();
      return calculated;
    };
    const calculate = (name: string | symbol) => (...asked: unknown[]) => {
      const result: unknown = Reflect.apply(Reflect.get(subtle, name), subtle, asked);
      // Comparer deux empreintes répond aussitôt : personne ne passe pendant ce temps.
      return result instanceof Promise ? meanwhile(result) : result;
    };
    const spy = vi.spyOn(crypto, "subtle", "get").mockReturnValue(new Proxy(subtle, { get: (_, name) => calculate(name) }));
    const answer = await slow();
    spy.mockRestore();
    // Elle n'a pas fait tant de calculs : l'autre n'est pas passée.
    if (calculations < nth) return { alone: answer, overtaken };
    overtaken.add(answer);
  }
}

describe("sans passkey", () => {
  it("ne montre que la porte close : aucun chiffre, et rien d'écrit", async () => {
    const totals = vi.spyOn(Operations.prototype, "dailyTotals");
    const stranger = { base: REMOTE, setup: (await newLink()).setup };
    const signature = { id: "AAAA", authenticatorData: "AAAA", clientData: "AAAA", signature: "AAAA" };
    const paths = Object.values(dashboardPaths);
    const claims: Asked[] = [
      {},
      { cookie: "dashboard=" },
      { cookie: `dashboard=${randomToken()}` },
      { cookie: `__Host-dashboard=${randomToken()}; autre=1` },
      // Rien n'est vérifié devant ce Worker : un en-tête de Cloudflare Access, n'importe qui l'écrit.
      { headers: { "Cf-Access-Jwt-Assertion": "e30.e30.AAAA", "Cf-Access-Authenticated-User-Email": "moi@exemple.test" } },
      { headers: { Authorization: `Bearer ${randomToken()}` } },
    ];
    for (const claim of claims) {
      const asked = { ...stranger, ...claim };
      expect(await view(asked), JSON.stringify(claim)).toBe(CLOSED);
      for (const path of [...paths, "/api/inconnu"]) expect(await statusOf(ask(path, asked)), path).toBe(401);
      for (const path of paths.filter((each) => !each.startsWith("/api/entrance/"))) expect(await statusOf(post(path, { id: "AAAAAAAAAAAAAAAAAAAAAA" }, asked)), path).toBe(401);
    }
    expect(await statusOf(post(dashboardPaths.challenge, {}, stranger))).toBe(404);
    expect(await statusOf(post(dashboardPaths.challenge, { code: randomToken() }, stranger))).toBe(404);
    expect(await statusOf(post(dashboardPaths.enter, signature, stranger))).toBe(404);
    expect(await statusOf(post(dashboardPaths.passkey, { code: randomToken(), attestation: "AAAA", clientData: "AAAA" }, stranger))).toBe(404);
    expect(await statusOf(ask(dashboardPaths.leave, { ...stranger, method: "POST", cookie: `__Host-dashboard=${randomToken()}` }))).toBe(204);
    expect(totals).not.toHaveBeenCalled();
    expect(await footprint(door())).toEqual(NOTHING);
  });

  it("ne sert que sa page : Cloudflare envoie ses fichiers, et répond sans lui aux adresses inconnues", async () => {
    files.mockClear();
    for (const path of ["/inconnu", "/index.html", "/assets/app-0123456789abcdef.js"]) expect(await statusOf(ask(path)), path).toBe(404);
    for (const method of ["POST", "DELETE"]) expect(await statusOf(ask("/", { method })), method).toBe(404);
    expect(files).not.toHaveBeenCalled();
    for (const method of ["GET", "HEAD"]) expect(await statusOf(ask("/", { method })), method).toBe(200);
  });
});

describe("création de la passkey", () => {
  it("ouvre le tableau à qui la crée avec le lien, puis à la passkey seule", async () => {
    const { soft, cookie } = await movedIn();
    expect(await view({ cookie })).toBe(OPEN);
    expect(await view()).toBe(CLOSED);
    const entered = await post(dashboardPaths.enter, await signatureOf(soft));
    expect(entered.status).toBe(204);
    expect(cookieOf(entered)).not.toBe(cookie);
    expect(await view({ cookie: cookieOf(entered) })).toBe(OPEN);
  });

  it("n'accepte un lien qu'une fois", async () => {
    const [soft, link] = [await SoftPasskey.make(), await newLink()];
    const creation = await creationOf(soft, link);
    expect(await statusOf(post(dashboardPaths.passkey, creation, link))).toBe(204);
    expect(await statusOf(post(dashboardPaths.passkey, creation, link))).toBe(404);
    expect(await askToCreate(link)).toBe(404);
  });

  it("refuse un lien d'avant le dernier utilisé, qu'il ait servi ou non, même encore dans l'heure", async () => {
    const prepared = async (link: Link) => ({ link, creation: await creationOf(await SoftPasskey.make(), link) });
    const [used, unopened] = [await prepared(await newLink()), await prepared(await newLink())];
    expect(await statusOf(post(dashboardPaths.passkey, used.creation, used.link))).toBe(204);
    wait(1);
    const { cookie } = await movedIn();
    // Une demande reçue avant que le réglage change porte encore l'ancien.
    for (const { link, creation } of [used, unopened]) {
      expect(await askToCreate(link)).toBe(404);
      expect(await statusOf(post(dashboardPaths.passkey, creation, link))).toBe(404);
    }
    expect(await view({ cookie })).toBe(OPEN);
  });

  it("refuse aussi le dernier lien utilisé d'un tableau qui n'en a gardé que l'empreinte, et en accepte un neuf", async () => {
    const link = await newLink();
    // Ce que range la version en ligne le 24 décembre 2026 (étiquette deploy-20261224-1412).
    await runInDurableObject(door(), (_instance, { storage }) => storage.kv.put("used-code", link.setup.split(".")[0]));
    expect(await askToCreate(link)).toBe(404);
    expect(await askToCreate(await newLink())).toBe(200);
  });

  it("ne crée qu'une passkey avec un lien ouvert deux fois au même moment", async () => {
    const answers = await answersTo(async () => {
      const link = await newLink();
      const [slow, fast] = [await creationOf(await SoftPasskey.make(), link), await creationOf(await SoftPasskey.make(), link)];
      return {
        slow: () => statusOf(post(dashboardPaths.passkey, slow, link)),
        fast: async () => expect(await statusOf(post(dashboardPaths.passkey, fast, link))).toBe(204),
      };
    });
    expect(answers).toEqual({ alone: 204, overtaken: new Set([404]) });
  });

  it("ne crée rien avec un lien pendant qu'un plus récent sert", async () => {
    const answers = await answersTo(async () => {
      wait(1);
      const older = await newLink();
      const creation = await creationOf(await SoftPasskey.make(), older);
      wait(1);
      return { slow: () => statusOf(post(dashboardPaths.passkey, creation, older)), fast: movedIn };
    });
    expect(answers).toEqual({ alone: 204, overtaken: new Set([404]) });
  });

  it("refuse un lien trop vieux, inconnu, ou que le tableau n'attend pas", async () => {
    const [soft, link] = [await SoftPasskey.make(), await newLink()];
    expect(await askToCreate(link)).toBe(200);
    const creation = await creationOf(soft, link);
    for (const setup of [undefined, "", "illisible", `${randomToken()}.123`, (await newLink()).setup]) {
      expect(await statusOf(post(dashboardPaths.challenge, { code: link.code }, { ...(setup !== undefined && { setup }) })), setup).toBe(404);
      expect(await statusOf(post(dashboardPaths.passkey, creation, { ...(setup !== undefined && { setup }) })), setup).toBe(404);
    }
    wait(60 * MINUTE + 1);
    expect(await askToCreate(link)).toBe(404);
    expect(await statusOf(post(dashboardPaths.passkey, creation, link))).toBe(404);
  });

  it("refuse un lien qui durerait plus d'une heure : pnpm passkey n'en écrit pas, un jeton volé le pourrait", async () => {
    const { code, setup } = await newLink();
    const [codeHash] = setup.split(".");
    // Une heure, et ce que deux horloges peuvent avoir d'écart.
    const lasting = (minutes: number) => ({ code, setup: `${codeHash}.${Date.now() + minutes * MINUTE}` });
    expect(await askToCreate(lasting(64))).toBe(200);
    const creation = await creationOf(await SoftPasskey.make(), lasting(64));
    for (const link of [lasting(66), { code, setup: `${codeHash}.9999999999999` }]) {
      expect(await askToCreate(link)).toBe(404);
      expect(await statusOf(post(dashboardPaths.passkey, creation, link))).toBe(404);
    }
  });

  it("refuse une passkey qui ne répond pas à notre défi, ou trop tard", async () => {
    const [soft, link] = [await SoftPasskey.make(), await newLink()];
    const place = { rpId: "localhost", origin: LOCAL };
    const invented = { code: link.code, ...(await soft.create(randomToken(), place)) };
    expect(await statusOf(post(dashboardPaths.passkey, invented, link))).toBe(403);
    const late = await creationOf(soft, link);
    wait(6 * MINUTE);
    expect(await statusOf(post(dashboardPaths.passkey, late, link))).toBe(403);
    // Le lien, lui, vaut encore : on recommence.
    expect(await statusOf(post(dashboardPaths.passkey, await creationOf(soft, link), link))).toBe(204);
  });

  it("remplace la passkey perdue, et ferme ce qu'elle avait ouvert", async () => {
    const lost = await movedIn();
    const kept = await signatureOf(lost.soft);
    const found = await movedIn();
    expect(await view({ cookie: lost.cookie })).toBe(CLOSED);
    expect(await statusOf(post(dashboardPaths.enter, kept))).toBe(404);
    expect(await statusOf(post(dashboardPaths.enter, await signatureOf(lost.soft)))).toBe(404);
    expect(await view({ cookie: found.cookie })).toBe(OPEN);
    expect(await statusOf(post(dashboardPaths.enter, await signatureOf(found.soft)))).toBe(204);
  });
});

describe("entrée avec la passkey", () => {
  it("ne rouvre pas avec une signature qui a déjà servi, ni avec une plus ancienne", async () => {
    const { soft } = await movedIn();
    const older = await signatureOf(soft);
    wait(1);
    const signature = await signatureOf(soft);
    expect(await statusOf(post(dashboardPaths.enter, signature))).toBe(204);
    expect(await statusOf(post(dashboardPaths.enter, signature))).toBe(403);
    expect(await statusOf(post(dashboardPaths.enter, older))).toBe(403);
  });

  it("n'ouvre qu'une fois quand une demande en double la même, ou quand la passkey change entre-temps", async () => {
    const enter = (signature: unknown) => statusOf(post(dashboardPaths.enter, signature));
    const { soft } = await movedIn();
    const doubled = await answersTo(async () => {
      // Chaque défi est plus récent que le dernier qui a servi.
      wait(1);
      const twice = await signatureOf(soft);
      return { slow: () => enter(twice), fast: async () => expect(await enter(twice)).toBe(204) };
    });
    expect(doubled).toEqual({ alone: 204, overtaken: new Set([403]) });
    const replaced = await answersTo(async () => {
      wait(1);
      const lost = await signatureOf((await movedIn()).soft);
      return { slow: () => enter(lost), fast: movedIn };
    });
    expect(replaced).toEqual({ alone: 204, overtaken: new Set([403]) });
  });

  it("refuse un défi qui a trop attendu, ou qui n'est pas de nous", async () => {
    const { soft } = await movedIn();
    const late = await signatureOf(soft);
    wait(5 * MINUTE + 1);
    expect(await statusOf(post(dashboardPaths.enter, late))).toBe(403);
    const invented = await soft.sign(randomToken(), { rpId: "localhost", origin: LOCAL });
    expect(await statusOf(post(dashboardPaths.enter, invented))).toBe(403);
  });

  it("refuse une autre passkey, même sous le nom de la bonne", async () => {
    const { soft } = await movedIn();
    expect(await statusOf(post(dashboardPaths.enter, await signatureOf(await SoftPasskey.make())))).toBe(404);
    expect(await statusOf(post(dashboardPaths.enter, await signatureOf(await soft.forged())))).toBe(403);
    expect(await statusOf(post(dashboardPaths.enter, await signatureOf(soft)))).toBe(204);
  });

  it("refuse une demande venue d'un autre site, ou mal formée", async () => {
    const [{ soft }, link] = [await movedIn(), await newLink()];
    const signature = await signatureOf(soft);
    for (const origin of [null, "https://ailleurs.example", "http://localhost:8788"]) {
      for (const path of [dashboardPaths.challenge, dashboardPaths.enter, dashboardPaths.passkey, dashboardPaths.leave]) expect(await statusOf(post(path, signature, { origin })), `${origin} ${path}`).toBe(403);
    }
    for (const changed of [{ id: 1 }, { signature: undefined }, { clientData: "é" }, { authenticatorData: "A" }]) {
      expect(await statusOf(post(dashboardPaths.enter, { ...signature, ...changed })), JSON.stringify(changed)).toBe(400);
    }
    for (const body of [null, [], { code: 1 }, { ...(await creationOf(soft, link)), attestation: "é" }]) expect(await statusOf(post(dashboardPaths.passkey, body, link)), JSON.stringify(body)).toBe(400);
    expect(await statusOf(post(dashboardPaths.challenge, { code: 1 }, link))).toBe(400);
  });
});

describe("session du tableau de bord", () => {
  it("se ferme au bout d'une semaine", async () => {
    const { cookie } = await movedIn();
    wait(WEEK - 1);
    expect(await view({ cookie })).toBe(OPEN);
    wait(1);
    expect(await view({ cookie })).toBe(CLOSED);
  });

  it("se ferme des deux côtés quand on se déconnecte, sans fermer celle d'un autre appareil", async () => {
    const { soft, cookie: phone } = await movedIn();
    const laptop = cookieOf(await post(dashboardPaths.enter, await signatureOf(soft)));
    expect(await view({ cookie: phone })).toBe(OPEN);
    const left = await ask(dashboardPaths.leave, { method: "POST", cookie: phone });
    expect(left.status).toBe(204);
    expect(left.headers.get("Set-Cookie")).toBe("dashboard=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
    expect(await view({ cookie: phone })).toBe(CLOSED);
    expect(await view({ cookie: laptop })).toBe(OPEN);
  });

  it("reste ouverte, et le dit, quand le portier n'a pas pu la fermer", async () => {
    const { cookie } = await movedIn();
    vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(Doorkeeper.prototype, "leave").mockRejectedValueOnce(new Error("portier en panne"));
    const left = await ask(dashboardPaths.leave, { method: "POST", cookie });
    // Oublier le cookie ferait croire la session finie, alors qu'une copie ouvrirait encore.
    expect([left.status, left.headers.get("Set-Cookie")]).toEqual([503, null]);
    expect(await view({ cookie })).toBe(OPEN);
  });

  it("tient dans un cookie que la page ne lit pas et que le site public ne reçoit pas", async () => {
    const link = await newLink();
    const response = await post(dashboardPaths.passkey, await creationOf(await SoftPasskey.make(), link, REMOTE), { base: REMOTE, ...link });
    const [cookie = "", ...rules] = (response.headers.get("Set-Cookie") ?? "").split("; ");
    expect(cookie).toMatch(/^__Host-dashboard=[\w-]{43}$/);
    expect(rules).toEqual(["Path=/", "Max-Age=604800", "HttpOnly", "SameSite=Lax", "Secure"]);
    expect(await view({ base: REMOTE, cookie: `autre=1; ${cookie}` })).toBe(OPEN);
    // Sans son préfixe, un cookie a pu être posé par un autre sous-domaine : il ne compte pas.
    expect(await view({ base: REMOTE, cookie: cookie.replace("__Host-", "") })).toBe(CLOSED);
  });

  it("ne garde que des empreintes : ni le jeton des sessions, ni le code du lien", async () => {
    const [soft, link] = [await SoftPasskey.make(), await newLink()];
    const created = await post(dashboardPaths.passkey, await creationOf(soft, link), link);
    const entered = await post(dashboardPaths.enter, await signatureOf(soft));
    const tokens = [created, entered].map((response) => cookieOf(response).split("=")[1] ?? "");
    const kept = await runInDurableObject(door(), (_instance, { storage }) => Object.fromEntries(storage.kv.list()));
    expect(Object.keys(kept).toSorted()).toEqual(["challenge-key", "last-challenge", "passkey", "sessions", "used-code", "used-expires-at"]);
    for (const secret of [...tokens, link.code]) expect(JSON.stringify(kept)).not.toContain(secret);
  });
});
