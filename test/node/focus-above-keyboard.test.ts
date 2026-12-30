/**
 * Un champ se déplie et prend le focus : sur un téléphone, le clavier monte alors, et peut le couvrir. Les positions
 * sont celles relevées dans Safari, sur un iPhone simulé (iOS 27.2) : une page vue sur 699 px, 396 avec le clavier.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusAboveKeyboard } from "../../src/client/design-system/focus-above-keyboard";

interface Phone {
  /** Ce qu'on voit de la page, et de combien elle a défilé : comptés à part par certains navigateurs. */
  height?: number;
  pageTop?: number;
  scrollY?: number;
  lessMotion?: boolean;
}

/** Le champ est à 548 px du haut de la page, et haut de 48. */
function phone({ height = 699, scrollY = 0, pageTop = scrollY, lessMotion = false }: Phone = {}) {
  const seen = Object.assign(new EventTarget(), { height, pageTop });
  vi.stubGlobal("window", { scrollY, visualViewport: seen, matchMedia: () => ({ matches: lessMotion }) });
  const field = {
    focus: vi.fn<() => void>(),
    scrollIntoView: vi.fn<(options: ScrollIntoViewOptions) => void>(),
    getBoundingClientRect: () => ({ top: 548 - scrollY, bottom: 596 - scrollY }) as DOMRect,
  };
  focusAboveKeyboard(field as Partial<HTMLElement> as HTMLElement);
  const keyboard = () => {
    seen.height = 396;
    seen.dispatchEvent(new Event("resize"));
  };
  return { field, keyboard };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("un champ qui se déplie en prenant le focus", () => {
  it("remonte quand le clavier vient le couvrir", () => {
    const { field, keyboard } = phone();
    expect(field.focus).toHaveBeenCalledOnce();
    expect(field.scrollIntoView).not.toHaveBeenCalled();
    keyboard();
    expect(field.scrollIntoView.mock.calls).toEqual([[{ block: "center", behavior: "smooth" }]]);
  });

  it("remonte tout de suite si le clavier est déjà là", () => {
    const { field } = phone({ height: 396 });
    expect(field.scrollIntoView.mock.calls).toEqual([[{ block: "center", behavior: "smooth" }]]);
  });

  it("ne bouge pas s'il se voit, que le navigateur compte depuis le haut de la page ou de ce qu'on en voit", () => {
    // Safari l'a remonté de lui-même.
    const safari = phone({ scrollY: 374 });
    safari.keyboard();
    expect(safari.field.scrollIntoView).not.toHaveBeenCalled();
    // Chrome compte le même endroit autrement : la page a défilé de 71 px, et ce qu'on en voit, de 303 de plus.
    const chrome = phone({ scrollY: 71, pageTop: 374, height: 396 });
    chrome.keyboard();
    expect(chrome.field.scrollIntoView).not.toHaveBeenCalled();
  });

  it("remonte d'un coup pour qui a demandé moins de mouvement", () => {
    const { field, keyboard } = phone({ lessMotion: true });
    keyboard();
    expect(field.scrollIntoView.mock.calls).toEqual([[{ block: "center", behavior: "auto" }]]);
  });

  it("rend la page à la personne une seconde après", () => {
    const { field, keyboard } = phone();
    vi.advanceTimersByTime(1000);
    keyboard();
    expect(field.scrollIntoView).not.toHaveBeenCalled();
  });
});
