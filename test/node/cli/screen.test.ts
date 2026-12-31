/** Ce qui arrive à l'écran de la personne : à lire, jamais à exécuter. Le terminal est joué par le test. */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NodeFiles } from "../../../src/cli/adapters/node-files";
import { NodeTerminal } from "../../../src/cli/adapters/node-terminal";

/** La fenêtre où tourne l'outil, /dev/tty : ce qu'on y tape s'affiche, sauf en mode brut. */
const tty = vi.hoisted(() => ({ screen: "", raw: false, type: (_keys: string) => {} }));
vi.mock("node:tty", async (original) => {
  const { EventEmitter } = await import("node:events");
  class Keyboard extends EventEmitter {
    constructor() {
      super();
      tty.type = (keys) => {
        if (!tty.raw) tty.screen += keys;
        this.emit("data", Buffer.from(keys));
      };
    }
    setRawMode(raw: boolean) {
      tty.raw = raw;
    }
    resume() {}
    destroy() {}
  }
  return { ...(await original<typeof import("node:tty")>()), isatty: () => true, ReadStream: Keyboard };
});
/** Un système peut ne pas savoir dire ce qu'est une sortie : cela n'empêche pas d'y écrire. */
const unknown = () => {
  throw Object.assign(new Error("sortie inconnue"), { code: "EISDIR" });
};
vi.mock("node:fs", async (original) => ({
  ...(await original<typeof import("node:fs")>()),
  fstatSync: () => unknown(),
  openSync: () => 0,
  closeSync: () => {},
  writeSync: (_screen: number, text: string) => {
    tty.screen += text;
  },
}));
beforeEach(() => {
  tty.screen = "";
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Efface l'écran, puis renverse le sens de lecture, de trois façons. */
const ACTING = "a\u001b[2J\u202e\u2067\u200fb";
const READABLE = "a\\x1b[2J\\u202e\\u2067\\u200fb";

function openTerminal() {
  const stopping = new AbortController();
  return new NodeTerminal({ signal: stopping.signal, interrupt: () => stopping.abort(new Error("Ctrl+C")) });
}

it("un nom venu du disque ou de la ligne de commande s'y lit, sans agir dessus", async () => {
  const screen: string[] = [];
  const write = (text: string | Uint8Array, done?: unknown) => {
    screen.push(String(text));
    if (typeof done === "function") done();
    return true;
  };
  vi.spyOn(process.stdout, "write").mockImplementation(write);
  vi.spyOn(process.stderr, "write").mockImplementation(write);
  const terminal = openTerminal();
  terminal.say(ACTING);
  await terminal.result(`${ACTING}\n`);
  expect(screen).toEqual([`${READABLE}\n`, `${READABLE}\n`]);
});

it("un texte reçu aussi, même quand on donne le terminal comme fichier : « -o /dev/stdout »", async () => {
  const folder = mkdtempSync(join(tmpdir(), "outil-"));
  const path = join(folder, "terminal");
  await new NodeFiles().save(path, new Blob([ACTING]), true);
  const shown = readFileSync(path, "utf8");
  rmSync(folder, { recursive: true });
  expect(shown).toBe(READABLE);
});

describe("une question", () => {
  /** Demande au terminal d'annoncer un collage, puis de ne plus le faire. */
  const [ANNOUNCED, FORGOTTEN] = ["\u001b[?2004h", "\u001b[?2004l"];

  it("répète un nom sans qu'il agisse, et montre la réponse qu'on tape", async () => {
    const answer = openTerminal().ask(ACTING);
    tty.type("oui\n");
    expect(await answer).toBe("oui");
    expect(tty.screen).toBe(`${READABLE} oui\n`);
  });

  it("dont la réponse est un secret n'en montre rien, puis rend le terminal comme avant, même après Ctrl+C", async () => {
    const answer = openTerminal().askHidden("Secret :");
    tty.type("hunter2");
    tty.type("\r");
    expect(await answer).toBe("hunter2");
    expect(tty).toMatchObject({ screen: `${ANNOUNCED}Secret : ${FORGOTTEN}\n`, raw: false });

    const interrupted = openTerminal().askHidden("Secret :");
    tty.type("hunter2\u0003");
    await expect(interrupted).rejects.toThrow("Ctrl+C");
    expect(tty.screen).not.toContain("hunter2");
    expect(tty.raw).toBe(false);
  });

  it("prend la suite d'un texte collé, qui sinon s'afficherait et que le shell exécuterait", async () => {
    vi.useFakeTimers();
    const answer = openTerminal().askHidden("Secret :");
    tty.type("ligne 1\r");
    // Un terminal qui n'annonce pas le collage en donne les lignes une à une, à quelques millisecondes d'écart.
    vi.advanceTimersByTime(40);
    tty.type("ligne 2\r");
    // Sur une connexion lente, la fin d'un long collage se fait attendre bien plus.
    vi.advanceTimersByTime(400);
    tty.type("ligne 3\r");
    vi.advanceTimersByTime(600);
    expect(await answer).toBe("ligne 1\nligne 2\nligne 3");
  });

  it("peut en suivre une autre sous Windows, où le clavier est l'entrée du programme, mise en pause entre les deux", async () => {
    const keys = Object.assign(new PassThrough(), { setRawMode: () => keys }) as unknown as typeof process.stdin & PassThrough;
    vi.spyOn(process, "platform", "get").mockReturnValue("win32");
    vi.spyOn(process, "stdin", "get").mockReturnValue(keys);
    vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const terminal = openTerminal();
    const typing = (answer: Promise<string | null>, typed: string) => {
      keys.write(typed);
      return answer;
    };
    expect(await typing(terminal.askHidden("Phrase de passe :"), "hunter2\r")).toBe("hunter2");
    expect(await typing(terminal.askHidden("La même :"), "hunter2\r")).toBe("hunter2");
    expect(await typing(terminal.ask("Remplacer ?"), "oui\r\n")).toBe("oui");
  }, 5000);
});
