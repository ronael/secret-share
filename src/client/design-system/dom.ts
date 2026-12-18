/**
 * Construction du DOM sans HTML en chaîne : la politique de sécurité (Trusted
 * Types) interdit innerHTML. Tout texte passe par textContent.
 */

export type Child = Node | string | null | undefined | false;
type AttributeValue = string | number | boolean | null | undefined;

export interface ElementProps {
  class?: string;
  attrs?: Record<string, AttributeValue>;
  text?: string;
  on?: { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void };
}

function present(child: Child): child is Node | string {
  return child !== null && child !== undefined && child !== false;
}

export function setAttributes(element: Element, attrs: Record<string, AttributeValue>): void {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) element.removeAttribute(name);
    else element.setAttribute(name, value === true ? "" : String(value));
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.class !== undefined) element.className = props.class;
  if (props.attrs !== undefined) setAttributes(element, props.attrs);
  if (props.text !== undefined) element.textContent = props.text;
  if (props.on !== undefined) {
    for (const [type, listener] of Object.entries(props.on)) {
      element.addEventListener(type, listener as EventListener);
    }
  }
  element.append(...children.filter(present));
  return element;
}

export function replaceChildren(parent: Element, ...children: Child[]): void {
  parent.replaceChildren(...children.filter(present));
}

let nextId = 0;
/** Identifiant unique pour relier un libellé, une aide ou une erreur à son champ. */
export function uniqueId(prefix: string): string {
  nextId += 1;
  return `${prefix}-${nextId}`;
}
