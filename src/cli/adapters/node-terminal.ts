import { closeSync, fstatSync, fsyncSync, openSync, writeFileSync, writeSync } from "node:fs";
import { addAbortSignal } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { isatty, ReadStream } from "node:tty";
import { HiddenLine } from "../hidden-line";
import type { Terminal } from "../ports";
import { visibleText } from "../visible-text";

/** Le terminal lui-même, quoi qu'on ait fait de l'entrée et des sorties du programme. */
const TERMINAL = "/dev/tty";
/** Demande au terminal d'annoncer ce qu'on y colle : voir `HiddenLine`. */
const ANNOUNCE_PASTE = "\u001b[?2004h";
const FORGET_PASTE = "\u001b[?2004l";
/** Revient au début de la ligne et l'efface. */
const REWRITE = "\r\u001b[K";
/** Dans les textes du site, il retient deux mots sur la même ligne. Un terminal l'ignore, ou l'affiche. */
const WORD_JOINER = "\u2060";
/**
 * Une fois la saisie finie, le temps de voir si la suite d'un texte collé arrive. Sans cela, elle
 * partirait au terminal, qui la prendrait pour des commandes.
 */
const PASTE_PAUSE_MS = 50;
/** Plusieurs lignes sont déjà là : c'est un collage, et une connexion lente peut en retenir la suite. */
const NEXT_LINE_PAUSE_MS = 500;

/** « > cle.txt ». Un système qui ne saurait pas le dire ne doit pas coûter le secret : dans le doute, non. */
function resultGoesToFile(): boolean {
  try {
    return fstatSync(1).isFile();
  } catch {
    return false;
  }
}

/**
 * Écrit sur la sortie standard, en entier ou en échouant. Quand elle va dans un fichier, Node n'y
 * écrit qu'une fois, sans dire si le disque presque plein n'en a pris qu'une partie.
 */
async function write(content: string | Uint8Array): Promise<void> {
  if (resultGoesToFile()) return writeFileSync(1, content);
  return new Promise((resolve, reject) => {
    process.stdout.write(content, (error) => (error ? reject(error) : resolve()));
  });
}

interface Keyboard {
  keys: ReadStream;
  show(text: string): void;
  close(): void;
}

/** Le clavier et l'écran de la personne, même quand un tube occupe l'entrée ; null s'il n'y a personne. */
function openKeyboard(): Keyboard | null {
  if (process.platform === "win32") {
    if (!isatty(0)) return null;
    return { keys: process.stdin, show: (text) => process.stderr.write(text), close: () => process.stdin.pause() };
  }
  try {
    const keys = new ReadStream(openSync(TERMINAL, "r"));
    const screen = openSync(TERMINAL, "w");
    return {
      keys,
      show: (text) => writeSync(screen, text),
      close() {
        keys.destroy();
        closeSync(screen);
      },
    };
  } catch {
    return null;
  }
}

export interface TerminalOptions {
  /** Ctrl+C. */
  signal: AbortSignal;
  /** Ctrl+C pendant une saisie cachée : le terminal ne l'envoie alors que comme une touche. */
  interrupt: () => void;
}

export class NodeTerminal implements Terminal {
  readonly showsResult = isatty(1);
  /** Quelqu'un regarde l'écran. */
  readonly #watched = isatty(2);
  readonly #options: TerminalOptions;
  #line: string | null = null;

  constructor(options: TerminalOptions) {
    this.#options = options;
    // Qui lisait la suite a pu partir (« | head ») : l'écriture le dira, sans arrêter le programme.
    for (const stream of [process.stdout, process.stderr]) stream.on("error", () => {});
  }

  async result(content: string | Blob): Promise<void> {
    this.progress(null);
    if (typeof content === "string") return write(this.showsResult ? visibleText(content) : content);
    for await (const chunk of content.stream()) await write(chunk);
    // Le serveur efface ensuite sa copie : celle-ci doit être sur le disque, et non en mémoire.
    if (resultGoesToFile()) fsyncSync(1);
  }

  say(text: string): void {
    this.progress(null);
    process.stderr.write(`${visibleText(text.replaceAll(WORD_JOINER, ""))}\n`);
  }

  note(text: string): void {
    if (this.#watched) this.say(text);
  }

  progress(line: string | null): void {
    if (!this.#watched || line === this.#line) return;
    this.#line = line;
    process.stderr.write(REWRITE + (line ?? ""));
  }

  async input(maxBytes: number): Promise<Uint8Array | null> {
    if (isatty(0)) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of addAbortSignal(this.#options.signal, process.stdin) as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
      total += chunk.length;
      if (total >= maxBytes) break;
    }
    return Buffer.concat(chunks).subarray(0, maxBytes);
  }

  ask(question: string): Promise<string | null> {
    let answer = "";
    return this.#question(question, (typed, done) => {
      answer += typed;
      const end = answer.indexOf("\n");
      if (end >= 0) done(answer.slice(0, end).trimEnd());
    });
  }

  askHidden(question: string): Promise<string | null> {
    const line = new HiddenLine();
    let pause: NodeJS.Timeout | undefined;
    return this.#question(
      question,
      (typed, done) => {
        clearTimeout(pause);
        const state = line.push(typed);
        if (state === "more") return;
        const longest = line.text.includes("\n") ? NEXT_LINE_PAUSE_MS : PASTE_PAUSE_MS;
        pause = setTimeout(() => (state === "interrupted" ? this.#options.interrupt() : done(line.text)), longest);
      },
      true,
    );
  }

  /** Pose la question, et donne à `read` ce que la personne tape, jusqu'à ce qu'il appelle `done`. */
  #question(question: string, read: (typed: string, done: (answer: string) => void) => void, hidden = false): Promise<string | null> {
    const { signal } = this.#options;
    const keyboard = openKeyboard();
    if (keyboard === null) return Promise.resolve(null);
    const { keys } = keyboard;
    const decoder = new StringDecoder("utf8");
    this.progress(null);
    return new Promise<string | null>((resolve, reject) => {
      const stop = () => {
        signal.removeEventListener("abort", abandon);
        keys.off("data", typed).off("end", closed).off("error", abandon);
        if (hidden) {
          keys.setRawMode(false);
          keyboard.show(`${FORGET_PASTE}\n`);
        }
        keyboard.close();
      };
      const done = (answer: string) => {
        stop();
        resolve(answer);
      };
      const abandon = () => {
        stop();
        reject(signal.reason);
      };
      const typed = (data: Buffer) => read(decoder.write(data), done);
      // Ctrl+D sur une ligne vide, ou une fenêtre qu'on ferme.
      const closed = () => done("");
      signal.addEventListener("abort", abandon, { once: true });
      keys.on("data", typed).on("end", closed).on("error", abandon);
      // Sous Windows, la question d'avant a mis ce même clavier en pause, et l'écouter ne le relance pas.
      keys.resume();
      if (hidden) keys.setRawMode(true);
      keyboard.show(`${hidden ? ANNOUNCE_PASTE : ""}${visibleText(question)} `);
    });
  }
}
