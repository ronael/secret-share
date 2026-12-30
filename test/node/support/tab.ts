/**
 * Un onglet : son adresse, ce qu'il garde, et le vrai point d'entrée de la page (src/client/main.tsx), face au serveur
 * en mémoire. Rien ne s'affiche : le test agit sur les stores, comme le feraient les écrans.
 */
import { vi } from "vitest";
import * as http from "../../../src/client/core/http";
import type { Readable } from "../../../src/client/core/store";
import type { AnswerStore } from "../../../src/client/features/answer/store";
import type { OpenStore } from "../../../src/client/features/open/store";
import type { service } from "./request-pages";

/** Attend qu'un store en arrive là. */
export function until<S>(store: Readable<S>, arrived: (state: S) => boolean): Promise<S> {
  return new Promise((resolve) => {
    const state = store.get();
    if (arrived(state)) return resolve(state);
    const stop = store.subscribe((next) => {
      if (!arrived(next)) return;
      stop();
      resolve(next);
    });
  });
}

/** Les écrans d'un lien envoyé : répondre, ou dire que la demande est la sienne ; puis lire la réponse. */
interface Screens {
  answer: AnswerStore;
  open: OpenStore;
}

/** Une variable, pour que TypeScript ne suive pas cet import jusqu'aux écrans, dont ce projet-ci ne lit pas le JSX. */
const ENTRY: string = "../../../src/client/main";

/** Ouvre ce lien dans un nouvel onglet. */
export async function openTab({ secrets, requests, passkeys }: Pick<ReturnType<typeof service>, "secrets" | "requests" | "passkeys">, link: string) {
  let address = new URL(link);
  let state: unknown = null;
  let routes: Readable<{ name: string; store: unknown }> | null = null;

  /** À la place d'un adaptateur : `new` rend ce serveur, ou ce gestionnaire de passkeys. */
  const instead = (known: object) =>
    function Adapter() {
      return known;
    };
  vi.doMock("../../../src/client/features/open/adapters/http-fetcher", () => ({ HttpSecretFetcher: instead(secrets) }));
  vi.doMock("../../../src/client/features/answer/adapters/http-answer-desk", () => ({ HttpAnswerDesk: instead(requests) }));
  vi.doMock("../../../src/client/features/ask/adapters/http-request-keeper", () => ({ HttpRequestKeeper: instead(requests) }));
  vi.doMock("../../../src/client/features/ask/adapters/browser-passkeys", () => ({ BrowserPasskeys: instead(passkeys) }));
  // Les mêmes erreurs des deux côtés : la page reconnaît les siennes à leur classe.
  vi.doMock("../../../src/client/core/http", () => http);
  vi.doMock("../../../src/client/app/mount", () => ({ mount: (_container: unknown, mounted: { routes: typeof routes }) => (routes = mounted.routes) }));

  vi.stubGlobal("document", { documentElement: {}, querySelector: () => null, getElementById: () => ({}) });
  vi.stubGlobal("window", {
    addEventListener: () => undefined,
    get location() {
      return address;
    },
    history: {
      get state() {
        return state;
      },
      replaceState(next: unknown, _title: string, to?: string) {
        state = structuredClone(next);
        if (to !== undefined) address = new URL(to, address);
      },
    },
  });

  async function load(type: NavigationTimingType): Promise<void> {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as unknown as PerformanceEntry]);
    vi.resetModules();
    await import(ENTRY);
  }

  await load("navigate");
  return {
    reload: () => load("reload"),
    /** Ce qu'y retrouverait la personne qui rouvre cet onglet. */
    left: () => ({ address: address.href, state }),
    /** L'écran de ce nom, quand la page y arrive. */
    async screen<Name extends keyof Screens>(name: Name): Promise<Screens[Name]> {
      if (routes === null) throw new Error("la page n'a rien affiché");
      return (await until(routes, (route) => route.name === name)).store as Screens[Name];
    },
  };
}
