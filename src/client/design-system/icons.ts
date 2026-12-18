/** Icônes au trait, dessinées ici : aucune ressource externe. */

const SVG_NS = "http://www.w3.org/2000/svg";

const PATHS = {
  /** Sceau : un cercle et le rabat d'une enveloppe. */
  seal: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z", "M7.5 10l4.5 3.2 4.5-3.2"],
  lock: ["M6.5 10.5h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z", "M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"],
  check: ["M5 12.5l4.2 4.2L19 7"],
  copy: ["M9 9h9.5v11H9z", "M15 9V4.5H5.5V15H9"],
  file: ["M7 3.5h6.5L18 8v12.5H7z", "M13.5 3.5V8H18"],
  upload: ["M12 15.5V4.5", "M7.5 9L12 4.5 16.5 9", "M4.5 15.5v4h15v-4"],
  download: ["M12 4.5v11", "M7.5 11l4.5 4.5 4.5-4.5", "M4.5 15.5v4h15v-4"],
  alert: ["M12 3.5l9 16H3z", "M12 10v4.5", "M12 17.2v.1"],
  close: ["M6.5 6.5l11 11", "M17.5 6.5l-11 11"],
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, className = "icon"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of PATHS[name]) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** Indicateur d'activité, animé en CSS (plus lentement si le mouvement est réduit). */
export function spinner(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon spinner");
  svg.setAttribute("aria-hidden", "true");
  const circle = document.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "8");
  svg.append(circle);
  return svg;
}
