import { describe, expect, it } from "vitest";
import { HiddenLine } from "../../../src/cli/hidden-line";

/** Tape ces suites de caractères l'une après l'autre ; rend le dernier état et le texte. */
function typed(...chunks: string[]) {
  const line = new HiddenLine();
  const states = chunks.map((chunk) => line.push(chunk));
  return { state: states.at(-1), text: line.text };
}

const UP = "\u001b[A";
const F5 = "\u001b[15~";
const pasted = (text: string) => `\u001b[200~${text}\u001b[201~`;

describe("saisie sans écho", () => {
  it("finit à Entrée ou à Ctrl+D, et s'interrompt à Ctrl+C", () => {
    expect(typed("hunter2", "\r")).toEqual({ state: "entered", text: "hunter2" });
    expect(typed("hunter2", "\u0004")).toEqual({ state: "ended", text: "hunter2" });
    expect(typed("hunter2", "\u0003").state).toBe("interrupted");
    expect(typed("hunt")).toEqual({ state: "more", text: "hunt" });
  });

  it("efface un caractère tel qu'on le voit, ou toute la ligne", () => {
    expect(typed("été\u007f\b").text).toBe("é");
    expect(typed("ete\u0301\u007f").text).toBe("et");
    expect(typed("ok👩‍👩‍👧\u007f").text).toBe("ok");
    expect(typed("\u007f\u007fa").text).toBe("a");
    expect(typed("raté\u0015bon").text).toBe("bon");
  });

  it("ignore les touches qui n'écrivent rien, même coupées en route", () => {
    expect(typed(`a${UP}b${F5}c`, "\u001b[1", ";5Cd", "\u001b", "e\u0001", "\r")).toEqual({ state: "entered", text: "abcde" });
  });

  it("garde les lignes d'un texte collé, sans les prendre pour Entrée", () => {
    const key = "-----BEGIN-----\r\n\tabc\r\r-----END-----\r";
    const text = "-----BEGIN-----\n\tabc\n\n-----END-----\n";
    expect(typed(pasted(key))).toEqual({ state: "more", text });
    expect(typed(pasted(key), "\r")).toEqual({ state: "entered", text });
    // Un long texte arrive en plusieurs fois, coupé n'importe où.
    for (let cut = 1; cut < pasted(key).length; cut++) {
      expect(typed(pasted(key).slice(0, cut), pasted(key).slice(cut)).text, `coupé à ${cut}`).toBe(text);
    }
  });

  it("lit jusqu'au bout un collage piégé, que Ctrl+C ou Ctrl+D couperait : le shell en exécuterait la suite", () => {
    for (const key of ["\u0003", "\u0004"]) {
      expect(typed(pasted(`a${key}\rtouch b\r`))).toEqual({ state: "more", text: "a\ntouch b\n" });
      // Si le terminal n'annonce pas le collage, la touche compte, et la suite se lit pour rien.
      expect(typed(`a${key}`, "\rtouch b\r")).toEqual({ state: typed(key).state, text: "a" });
    }
  });

  it("les garde aussi quand le terminal n'annonce pas le collage : la suite arrive aussitôt", () => {
    const line = new HiddenLine();
    expect(line.push("ligne 1\r")).toBe("entered");
    expect(line.push("\n\rligne 3\r")).toBe("entered");
    expect(line.text).toBe("ligne 1\n\nligne 3");
  });
});
