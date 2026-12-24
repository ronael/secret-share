/** Ce que la page fait de l'adresse à son arrivée : quel lien, ce qui en reste dans la barre, et ce que l'onglet retrouve. */
import { describe, expect, it } from "vitest";
import { type KeptLink, type KeptRequest, readArrival, type Visit } from "../../src/client/app/arrival";
import { buildLink, buildFollowLink, buildOwnerLink, buildRequestLink } from "../../src/crypto";
import { projectConfig } from "../../src/project/config";
import { newReaderToken } from "../../src/shared/protocol";

const ORIGIN = "https://pli.exemple";
const id = "BZUg3IdIksYTuOoAnK0O5w";
const key = new Uint8Array(32).fill(7);
const hashOf = (link: string) => new URL(link).hash;
const LINKS = {
  secret: hashOf(buildLink(ORIGIN, { id, master: key, hasPassphrase: false })),
  follow: hashOf(buildFollowLink(ORIGIN, { id, token: newReaderToken() })),
  request: hashOf(buildRequestLink(ORIGIN, { id, requestKey: key })),
  owner: hashOf(buildOwnerLink(ORIGIN, { id, ownerKey: key })),
};
const visit = (over: Partial<Visit>): Visit => ({ pathname: "/", search: "", hash: "", state: null, resuming: false, ...over });
const requestPage = projectConfig.pages.request.fr.path;

describe("un lien suivi", () => {
  it("un lien qui permet de lire quitte aussitôt la barre d'adresse", () => {
    expect(readArrival(visit({ hash: LINKS.secret }))).toEqual({ arrival: { kind: "secret", fragment: LINKS.secret, kept: null }, address: "/" });
    expect(readArrival(visit({ hash: LINKS.owner }))).toEqual({ arrival: { kind: "request", fragment: LINKS.owner, copied: true, byPrivateLink: true }, address: "/" });
  });

  it("un lien qui ne permet pas de lire y reste : la page se recharge et se garde en favori", () => {
    expect(readArrival(visit({ hash: LINKS.follow }))).toEqual({ arrival: { kind: "follow", fragment: LINKS.follow }, address: null });
    expect(readArrival(visit({ hash: LINKS.request }))).toEqual({ arrival: { kind: "answer", fragment: LINKS.request, reader: null }, address: null });
    // Rien de ce que l'onglet gardait avant ne survit à un nouveau lien.
    expect(readArrival(visit({ hash: LINKS.request, state: { link: "x" } })).address).toBe(`/${LINKS.request}`);
  });

  it("garde le reste de l'adresse, et traite tout autre texte comme un secret abîmé", () => {
    expect(readArrival(visit({ pathname: "/fr", search: "?a=1", hash: LINKS.secret })).address).toBe("/fr?a=1");
    expect(readArrival(visit({ hash: "#n'importe quoi" })).arrival).toEqual({ kind: "secret", fragment: "#n'importe quoi", kept: null });
  });
});

describe("un lien récrit par une application, « # » devenu « %23 »", () => {
  const rewritten = (hash: string) => `/%23${hash.slice(1)}`;

  it("ne se sert plus d'une clé partie au serveur avec l'adresse, et la retire de la barre", () => {
    expect(readArrival(visit({ pathname: rewritten(LINKS.secret) }))).toEqual({ arrival: { kind: "exposed", link: "secret" }, address: "/" });
    expect(readArrival(visit({ pathname: rewritten(LINKS.owner) }))).toEqual({ arrival: { kind: "exposed", link: "request" }, address: "/" });
    // Même abîmée, elle peut être presque entière.
    expect(readArrival(visit({ pathname: "/%23V1.abc" })).arrival).toEqual({ kind: "exposed", link: "secret" });
  });

  it("remet d'aplomb un lien qui ne permet pas de lire", () => {
    expect(readArrival(visit({ pathname: rewritten(LINKS.follow) }))).toEqual({ arrival: { kind: "follow", fragment: LINKS.follow }, address: `/${LINKS.follow}` });
    expect(readArrival(visit({ pathname: rewritten(LINKS.request) }))).toEqual({ arrival: { kind: "answer", fragment: LINKS.request, reader: null }, address: `/${LINKS.request}` });
  });

  it("laisse les autres adresses au Worker", () => {
    expect(readArrival(visit({ pathname: "/%23x1.abc" })).arrival).toEqual({ kind: "page" });
    expect(readArrival(visit({ pathname: "/sous/%23v1.abc" })).arrival).toEqual({ kind: "page" });
  });
});

describe("une page rechargée", () => {
  const link: KeptLink = { link: LINKS.secret, reader: newReaderToken(), tried: true, asked: true, alone: true };
  const request: KeptRequest = { request: LINKS.owner, copied: false, byPrivateLink: false };

  it("reprend le secret là où il en était, avec le même jeton de lecture", () => {
    expect(readArrival(visit({ state: link, resuming: true }))).toEqual({ arrival: { kind: "secret", fragment: LINKS.secret, kept: link }, address: null });
  });

  it("à l'adresse d'une demande, ne retrouve qu'un jeton de lecture", () => {
    const { reader } = link;
    expect(readArrival(visit({ hash: LINKS.request, state: { reader }, resuming: true }))).toEqual({ arrival: { kind: "answer", fragment: LINKS.request, reader }, address: null });
    for (const state of [{ reader: "court" }, { request: LINKS.owner }]) {
      expect(readArrival(visit({ hash: LINKS.request, state, resuming: true }))).toEqual({ arrival: { kind: "answer", fragment: LINKS.request, reader: null }, address: `/${LINKS.request}` });
    }
  });

  it("retrouve la demande, et sait encore si son lien privé avait été copié", () => {
    expect(readArrival(visit({ pathname: requestPage, state: request, resuming: true }))).toEqual({
      arrival: { kind: "request", fragment: LINKS.owner, copied: false, byPrivateLink: false },
      address: null,
    });
  });

  it("se souvient qu'on est venu par le lien privé d'une demande : elle est peut-être celle d'un autre", () => {
    const given: KeptRequest = { ...request, copied: true, byPrivateLink: true };
    expect(readArrival(visit({ pathname: requestPage, state: given, resuming: true })).arrival).toMatchObject({ kind: "request", copied: true, byPrivateLink: true });
    // Un onglet ouvert avant une mise à jour ne le dit pas.
    expect(readArrival(visit({ pathname: requestPage, state: { request: LINKS.owner, copied: true }, resuming: true })).arrival).toMatchObject({ kind: "request", byPrivateLink: false });
  });

  it("une nouvelle visite à la même adresse veut la page, pas ce qu'on y faisait : Chrome garde pourtant l'état", () => {
    for (const [pathname, state] of [["/", link], [requestPage, request]] as const) {
      expect(readArrival(visit({ pathname, state }))).toEqual({ arrival: { kind: "page" }, address: pathname });
    }
  });

  it("n'accorde rien à un état d'une autre page, ou écrit par quelqu'un d'autre", () => {
    const states = [link, request, { link: LINKS.secret }, { link: LINKS.secret, reader: "court" }, { request: 4 }, "texte", 12];
    for (const state of [{ ...link, reader: 1 }, ...states.slice(2)]) {
      expect(readArrival(visit({ state, resuming: true }))).toEqual({ arrival: { kind: "page" }, address: "/" });
    }
    const legal = projectConfig.pages.legal.fr.path;
    for (const state of states) expect(readArrival(visit({ pathname: legal, state, resuming: true })).arrival).toEqual({ kind: "page" });
  });

  it("un lien suivi l'emporte sur ce que l'onglet gardait", () => {
    expect(readArrival(visit({ hash: LINKS.follow, state: link, resuming: true })).arrival).toEqual({ kind: "follow", fragment: LINKS.follow });
  });
});
