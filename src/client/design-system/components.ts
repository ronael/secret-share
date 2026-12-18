/**
 * Composants de l'interface. Chacun reçoit ses données et ses actions en
 * paramètres, ne connaît aucune feature, et gère ses états : occupé, désactivé,
 * erreur, focus visible, mouvement réduit.
 */
import { type Child, h, replaceChildren, setAttributes, uniqueId } from "./dom";
import { icon, type IconName, spinner } from "./icons";

// --- Bouton -----------------------------------------------------------------

export interface ButtonOptions {
  label: string;
  variant?: "primary" | "secondary" | "quiet";
  icon?: IconName;
  type?: "button" | "submit";
  onClick?: () => void;
}

export interface ButtonHandle {
  element: HTMLButtonElement;
  setLabel(label: string, iconName?: IconName): void;
  setBusy(busy: boolean, busyLabel?: string): void;
  setDisabled(disabled: boolean): void;
}

export function button(options: ButtonOptions): ButtonHandle {
  const label = h("span", { class: "button__label", text: options.label });
  const iconSlot = h("span", { class: "button__icon" }, options.icon ? icon(options.icon) : null);
  const element = h(
    "button",
    {
      class: `button button--${options.variant ?? "primary"}`,
      attrs: { type: options.type ?? "button" },
      on: options.onClick ? { click: () => options.onClick?.() } : {},
    },
    iconSlot,
    label,
  );
  let currentLabel = options.label;
  let currentIcon = options.icon;
  return {
    element,
    setLabel(text, iconName) {
      currentLabel = text;
      currentIcon = iconName;
      label.textContent = text;
      replaceChildren(iconSlot, iconName ? icon(iconName) : null);
    },
    setBusy(busy, busyLabel) {
      setAttributes(element, { "aria-busy": busy ? "true" : null, "aria-disabled": busy ? "true" : null });
      element.classList.toggle("is-busy", busy);
      label.textContent = busy && busyLabel ? busyLabel : currentLabel;
      replaceChildren(iconSlot, busy ? spinner() : currentIcon ? icon(currentIcon) : null);
    },
    setDisabled(disabled) {
      element.disabled = disabled;
    },
  };
}

// --- Champ ------------------------------------------------------------------

export interface FieldHandle {
  element: HTMLElement;
  setError(message: string | null): void;
}

/** Libellé, contrôle, aide et message d'erreur reliés pour les lecteurs d'écran. */
export function field(
  label: string,
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  hint?: string,
): FieldHandle {
  const id = control.id || uniqueId("champ");
  control.id = id;
  const hintId = `${id}-aide`;
  const errorId = `${id}-erreur`;
  const error = h("p", { class: "field__error", attrs: { id: errorId } });
  const errorFold = h("div", { class: "fold" }, h("div", { class: "fold__inner" }, error));
  setAttributes(control, { "aria-describedby": hint ? hintId : null });
  const element = h(
    "div",
    { class: "field" },
    h("label", { class: "field__label", attrs: { for: id }, text: label }),
    control,
    hint ? h("p", { class: "field__hint", attrs: { id: hintId }, text: hint }) : null,
    errorFold,
  );
  return {
    element,
    setError(message) {
      if (message !== null) error.textContent = message;
      errorFold.classList.toggle("is-shown", message !== null);
      element.classList.toggle("has-error", message !== null);
      setAttributes(control, {
        "aria-invalid": message !== null ? "true" : null,
        "aria-describedby": [hint ? hintId : null, message !== null ? errorId : null].filter(Boolean).join(" ") || null,
      });
    },
  };
}

/** Attributs d'un champ de secret : pas de correcteur en ligne ni de mémorisation par le navigateur. */
export const SECRET_INPUT_ATTRS = {
  autocomplete: "off",
  autocapitalize: "off",
  autocorrect: "off",
  spellcheck: "false",
  "data-gramm": "false",
  "data-gramm_editor": "false",
  "data-enable-grammarly": "false",
  "data-lt-active": "false",
} as const;

// --- Choix segmenté ----------------------------------------------------------

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
}

export interface SegmentedHandle<V extends string> {
  element: HTMLElement;
  setValue(value: V): void;
  setDisabled(disabled: boolean): void;
}

export function segmented<V extends string>(
  name: string,
  legend: string,
  options: readonly SegmentOption<V>[],
  value: V,
  onChange: (value: V) => void,
): SegmentedHandle<V> {
  const inputs = options.map((option) =>
    h("input", {
      class: "segmented__input",
      attrs: { type: "radio", name, value: option.value, checked: option.value === value },
      on: { change: () => onChange(option.value) },
    }),
  );
  const element = h(
    "fieldset",
    { class: "segmented" },
    h("legend", { class: "visually-hidden", text: legend }),
    ...options.map((option, index) =>
      h(
        "label",
        { class: "segmented__option" },
        inputs[index],
        option.icon ? icon(option.icon) : null,
        h("span", { text: option.label }),
      ),
    ),
  );
  return {
    element,
    setValue(next) {
      for (const input of inputs) input.checked = input.value === next;
    },
    setDisabled(disabled) {
      for (const input of inputs) input.disabled = disabled;
    },
  };
}

// --- Progression -------------------------------------------------------------

export interface ProgressHandle {
  element: HTMLElement;
  /** `fraction` null : durée inconnue. */
  set(label: string, fraction: number | null, valueText?: string): void;
}

export function progress(): ProgressHandle {
  const label = h("span", { class: "progress__label" });
  const value = h("span", { class: "progress__value" });
  const fill = h("span", { class: "progress__fill" });
  const track = h("span", { class: "progress__track", attrs: { role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100 } }, fill);
  const element = h("div", { class: "progress" }, h("div", { class: "progress__text" }, label, value), track);
  return {
    element,
    set(text, fraction, valueText) {
      label.textContent = text;
      value.textContent = valueText ?? "";
      track.classList.toggle("is-indeterminate", fraction === null);
      setAttributes(track, {
        "aria-label": text,
        "aria-valuenow": fraction === null ? null : Math.round(fraction * 100),
        "aria-valuetext": valueText ?? null,
      });
      fill.style.transform = `scaleX(${fraction ?? 0})`;
    },
  };
}

// --- Message -----------------------------------------------------------------

export interface NoticeHandle {
  element: HTMLElement;
  show(message: string): void;
  hide(): void;
}

/** Message d'erreur qui se déplie et s'annonce, puis se replie en fondu. */
export function notice(tone: "warning" | "info" = "warning"): NoticeHandle {
  const text = h("p", { class: "notice__text" });
  const box = h("div", { class: `notice notice--${tone}`, attrs: { role: tone === "warning" ? "alert" : "status" } }, icon(tone === "warning" ? "alert" : "check"), text);
  const element = h("div", { class: "fold" }, h("div", { class: "fold__inner" }, box));
  return {
    element,
    show(message) {
      text.textContent = message;
      element.classList.add("is-shown");
    },
    hide() {
      element.classList.remove("is-shown");
    },
  };
}

/** Bloc repliable générique (même mouvement que les messages). */
export function fold(...children: Child[]): { element: HTMLElement; setShown(shown: boolean): void } {
  const element = h("div", { class: "fold" }, h("div", { class: "fold__inner" }, ...children));
  return { element, setShown: (shown) => element.classList.toggle("is-shown", shown) };
}

// --- Copier ------------------------------------------------------------------

/**
 * Bouton « Copier ». Si le presse-papiers est refusé, le texte est sélectionné
 * pour une copie à la main.
 */
export function copyButton(label: string, getText: () => string, selectFallback: () => void): ButtonHandle {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const handle = button({
    label,
    icon: "copy",
    variant: "secondary",
    onClick: () => {
      clearTimeout(timer);
      navigator.clipboard.writeText(getText()).then(
        () => {
          handle.element.classList.add("is-done");
          handle.setLabel("Copié", "check");
          timer = setTimeout(() => {
            handle.element.classList.remove("is-done");
            handle.setLabel(label, "copy");
          }, 2000);
        },
        () => {
          selectFallback();
          handle.setLabel("Sélectionné : copiez-le", "copy");
          timer = setTimeout(() => handle.setLabel(label, "copy"), 4000);
        },
      );
    },
  });
  handle.element.setAttribute("aria-live", "polite");
  return handle;
}

// --- En-tête d'écran -----------------------------------------------------------

/** Titre sur deux lignes : l'essentiel, puis la précision en gris. */
export function heading(main: string, soft: string): HTMLHeadingElement {
  return h(
    "h1",
    { class: "title", attrs: { tabindex: "-1" } },
    h("span", { class: "title__main", text: main }),
    " ",
    h("span", { class: "title__soft", text: soft }),
  );
}
