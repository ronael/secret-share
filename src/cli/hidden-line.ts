/**
 * Une réponse tapée sans s'afficher. Le terminal ne fait alors plus rien de lui-même : effacer,
 * finir ou interrompre se lisent ici, dans ce qu'envoie le clavier. Un secret collé, une clé privée
 * par exemple, peut compter plusieurs lignes : elles en font partie, et ne valident rien.
 */

const ESCAPE = "\u001b";
/** Après Échap : une touche qui n'écrit rien (flèche, F5…), envoyée comme une suite de caractères. */
const FUNCTION_KEY = /^(?:\[[0-?]*[ -/]*[@-~]|O[A-Za-z]|[^[O])/;
/** Le début d'une telle suite, dont la fin n'est pas encore arrivée. */
const UNFINISHED = /^(?:\[[0-?]*[ -/]*|O)?$/;
/** Un terminal récent annonce ce qu'on y colle, entre ces deux suites. */
const PASTE_START = "[200~";
const PASTE_END = "[201~";

/** Ctrl+C et Ctrl+D : la saisie s'arrête là, et la suite ne compte plus. */
const LAST_KEYS: ReadonlyMap<string, Typed> = new Map([
  ["\u0003", "interrupted"],
  ["\u0004", "ended"],
]);
const CLEAR = "\u0015";
const ERASE: ReadonlySet<string> = new Set(["\b", "\u007f"]);

/**
 * « more » : la suite est attendue. « entered » : on vient de presser Entrée, ou un texte collé va
 * à la ligne dans un terminal qui ne l'annonce pas ; dans ce cas, la suite arrive aussitôt.
 */
export type Typed = "more" | "entered" | "ended" | "interrupted";

export class HiddenLine {
  #text = "";
  #pasting = false;
  /** Un retour à la ligne, dont seule la suite dira s'il valide ou s'il fait partie du texte. */
  #breaking = false;
  #over: Typed | null = null;
  #previous = "";
  #unfinished = "";

  get text(): string {
    return this.#text;
  }

  push(data: string): Typed {
    // La touche Échap, pressée seule, n'écrit rien : seul un crochet en fait le début d'une suite.
    let rest = this.#unfinished === ESCAPE && !data.startsWith("[") ? data : this.#unfinished + data;
    this.#unfinished = "";
    while (rest !== "" && this.#over === null) {
      if (rest.startsWith(ESCAPE)) {
        rest = this.#skipKey(rest);
        continue;
      }
      const character = String.fromCodePoint(rest.codePointAt(0) ?? 0);
      rest = rest.slice(character.length);
      // Dans un collage, ce ne sont pas des touches : s'y arrêter laisserait la suite au shell, qui l'exécuterait.
      this.#over = this.#pasting ? null : (LAST_KEYS.get(character) ?? null);
      if (this.#over === null) this.#type(character);
      this.#previous = character;
    }
    return this.#over ?? (this.#breaking ? "entered" : "more");
  }

  /** Passe une touche qui n'écrit rien ; rend ce qui la suit. */
  #skipKey(data: string): string {
    const after = data.slice(ESCAPE.length);
    if (UNFINISHED.test(after)) {
      this.#unfinished = data;
      return "";
    }
    const key = FUNCTION_KEY.exec(after)?.[0] ?? "";
    if (key === PASTE_START) this.#pasting = true;
    if (key === PASTE_END) this.#pasting = false;
    return after.slice(key.length);
  }

  #type(character: string): void {
    if (character === "\r" || character === "\n") {
      // « \r\n » n'est qu'un retour à la ligne.
      if (character === "\n" && this.#previous === "\r") return;
      if (this.#pasting || this.#breaking) this.#text += "\n";
      this.#breaking = !this.#pasting;
      return;
    }
    if (character < " " && character !== "\t" && character !== CLEAR && !ERASE.has(character)) return;
    if (this.#breaking) this.#text += "\n";
    this.#breaking = false;
    if (character === CLEAR) this.#text = "";
    else if (ERASE.has(character)) this.#text = withoutLast(this.#text);
    else this.#text += character;
  }
}

/** Le texte sans son dernier caractère, tel qu'on le voit : un « é » peut en être deux pour la machine. */
function withoutLast(text: string): string {
  const last = Array.from(new Intl.Segmenter().segment(text)).at(-1);
  return text.slice(0, last?.index ?? 0);
}
