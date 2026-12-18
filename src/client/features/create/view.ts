import { projectConfig } from "../../../project/config/index";
import { textByteLength } from "../../../crypto";
import { formatDate, formatDuration, formatPercent, formatSize } from "../../core/format";
import {
  button,
  copyButton,
  field,
  fold,
  heading,
  notice,
  progress,
  SECRET_INPUT_ATTRS,
  segmented,
} from "../../design-system/components";
import { h, setAttributes } from "../../design-system/dom";
import { icon } from "../../design-system/icons";
import { swap } from "../../design-system/motion";
import type { CreateMode, CreateProblem, CreateState, CreateStore } from "./store";
import type { CreatedSecret } from "./usecases/create-secret";

const { textMaxBytes, fileMaxBytes } = projectConfig.limits;

function problemMessage(problem: CreateProblem, mode: CreateMode): string {
  switch (problem) {
    case "empty":
      return mode === "text" ? "Écrivez d'abord le secret à transmettre." : "Choisissez d'abord un fichier.";
    case "text-too-long":
      return `Ce texte dépasse ${formatSize(textMaxBytes)}. Pour un contenu plus long, envoyez-le comme fichier.`;
    case "file-too-large":
      return `Ce fichier dépasse ${formatSize(fileMaxBytes)}, la taille maximale.`;
    case "session-expired":
      return "Votre session a expiré. Rechargez la page pour vous reconnecter, puis recommencez.";
    case "network":
      return "L'envoi n'a pas abouti. Vérifiez votre connexion, puis réessayez.";
    case "server":
      return "Le serveur a refusé l'envoi. Réessayez dans un instant.";
  }
}

/** Indication de taille, affichée seulement quand on approche de la limite. */
function counterText(text: string): string {
  const used = textByteLength(text);
  if (used <= textMaxBytes * 0.75) return "";
  if (used <= textMaxBytes) return `Il reste ${formatSize(textMaxBytes - used)}.`;
  return `Trop long de ${formatSize(used - textMaxBytes)}.`;
}

export function mountCreatePage(container: HTMLElement, store: CreateStore): void {
  const initial = store.get();

  // --- Contenu : texte ou fichier ---
  const mode = segmented<CreateMode>(
    "contenu",
    "Type de contenu",
    [
      { value: "text", label: "Texte" },
      { value: "file", label: "Fichier" },
    ],
    initial.mode,
    (value) => store.setMode(value),
  );

  const textarea = h("textarea", {
    class: "input input--secret",
    attrs: { rows: 6, placeholder: "Mot de passe, code d'accès, clé…", ...SECRET_INPUT_ATTRS },
    on: { input: () => store.setText(textarea.value) },
  });
  // Lu avec le champ plutôt qu'annoncé à chaque touche ; l'envoi refusé, lui, est annoncé.
  const counter = h("span", { class: "counter" });
  const textField = field("Le secret", textarea, { aside: counter });
  const textPanel = h("div", { class: "panel" }, textField.element);

  const fileInput = h("input", {
    class: "visually-hidden",
    attrs: { type: "file" },
    on: { change: () => store.setFile(fileInput.files?.[0] ?? null) },
  });
  const dropTitle = h("span", { class: "drop__title" });
  const dropMeta = h("span", { class: "drop__meta" });
  const drop = h(
    "label",
    {
      class: "drop",
      on: {
        dragover: (event) => {
          event.preventDefault();
          drop.classList.add("is-over");
        },
        dragleave: () => drop.classList.remove("is-over"),
        drop: (event) => {
          event.preventDefault();
          drop.classList.remove("is-over");
          const file = event.dataTransfer?.files[0];
          if (file !== undefined) store.setFile(file);
        },
      },
    },
    fileInput,
    icon("upload", "icon drop__icon"),
    h("span", { class: "drop__text" }, dropTitle, dropMeta),
  );
  const removeFile = button({
    label: "Retirer le fichier",
    variant: "quiet",
    icon: "close",
    onClick: () => {
      fileInput.value = "";
      store.setFile(null);
    },
  });
  const removeFold = fold(h("div", { class: "row row--end" }, removeFile.element));
  const filePanel = h("div", { class: "panel" }, drop, removeFold.element);
  const panels = h("div", { class: "panels" }, textPanel, filePanel);

  // --- Réglages ---
  const ttl = h(
    "select",
    { class: "input select", on: { change: () => store.setTtl(Number(ttl.value)) } },
    ...projectConfig.ttl.optionsSeconds.map((seconds) =>
      h("option", { attrs: { value: seconds, selected: seconds === initial.ttlSeconds }, text: formatDuration(seconds) }),
    ),
  );
  const ttlField = field("Expire dans", ttl, { hint: "S'il n'a pas été ouvert avant." });
  const passphrase = h("input", {
    class: "input",
    attrs: { type: "text", placeholder: "Facultative", ...SECRET_INPUT_ATTRS },
    on: { input: () => store.setPassphrase(passphrase.value) },
  });
  const passphraseField = field("Phrase de passe", passphrase, {
    hint: "À donner autrement que le lien : de vive voix, par SMS…",
  });
  const settings = h("div", { class: "settings" }, ttlField.element, passphraseField.element);

  // --- Envoi ---
  const problem = notice("warning");
  const bar = progress();
  const barFold = fold(bar.element);
  const submit = button({ label: "Créer le lien", type: "submit", icon: "lock" });
  const cancel = button({ label: "Annuler l'envoi", variant: "quiet", onClick: () => store.cancel() });
  const cancelFold = h("span", { class: "fade" }, cancel.element);

  const form = h(
    "form",
    {
      class: "stack",
      attrs: { novalidate: true },
      on: {
        submit: (event) => {
          event.preventDefault();
          void store.submit();
        },
      },
    },
    mode.element,
    panels,
    settings,
    problem.element,
    barFold.element,
    h("div", { class: "actions" }, submit.element, cancelFold),
  );
  const title = heading("Envoyer un secret.", "Le lien ne s'ouvrira qu'une seule fois.");
  const editing = h("section", { class: "screen" }, title, form);

  function renderFile(file: File | null): void {
    dropTitle.textContent = file === null ? "Choisissez un fichier" : file.name;
    dropMeta.textContent =
      file === null ? `ou déposez-le ici. ${formatSize(fileMaxBytes)} au maximum.` : `${formatSize(file.size)}. Cliquez pour en choisir un autre.`;
    drop.classList.toggle("has-file", file !== null);
    removeFold.setShown(file !== null);
  }

  function render(state: CreateState, previous: CreateState): void {
    const working = state.phase.name === "working";
    const isText = state.mode === "text";

    mode.setValue(state.mode);
    mode.setDisabled(working);
    textPanel.classList.toggle("is-active", isText);
    filePanel.classList.toggle("is-active", !isText);
    setAttributes(textPanel, { inert: !isText });
    setAttributes(filePanel, { inert: isText });

    if (textarea.value !== state.text) textarea.value = state.text;
    if (passphrase.value !== state.passphrase) passphrase.value = state.passphrase;
    if (Number(ttl.value) !== state.ttlSeconds) ttl.value = String(state.ttlSeconds);
    textarea.readOnly = working;
    passphrase.readOnly = working;
    ttl.disabled = working;
    fileInput.disabled = working;
    drop.classList.toggle("is-disabled", working);
    removeFile.setDisabled(working);
    const over = textByteLength(state.text) > textMaxBytes;
    counter.textContent = counterText(state.text);
    counter.classList.toggle("is-over", over);
    textField.setInvalid(over);
    if (state.file !== previous.file || state === previous) renderFile(state.file);
    if (state.file === null && fileInput.files?.length) fileInput.value = "";

    const currentProblem = state.phase.name === "editing" ? state.phase.problem : null;
    if (currentProblem !== null) problem.show(problemMessage(currentProblem, state.mode));
    else problem.hide();

    submit.setBusy(working, isText ? "Chiffrement…" : "Chiffrement et envoi…");
    barFold.setShown(working && !isText);
    cancelFold.classList.toggle("is-shown", working && !isText);
    if (state.phase.name === "working") {
      const fraction = state.phase.progress;
      bar.set("Chiffrement et envoi", fraction, fraction === null ? undefined : formatPercent(fraction));
    }

    if (state.phase.name === "done" && previous.phase.name !== "done") {
      const done = doneScreen(state.phase.result, () => store.startOver());
      void swap(container, done).then(() => done.querySelector<HTMLElement>(".title")?.focus());
    }
    if (state.phase.name !== "done" && previous.phase.name === "done") {
      void swap(container, editing).then(() => (state.mode === "text" ? textarea : drop).focus());
    }
  }

  container.replaceChildren(editing);
  render(initial, initial);
  store.subscribe(render);
}

function doneScreen(result: CreatedSecret, startOver: () => void): HTMLElement {
  const link = h("p", { class: "link-text", attrs: { "aria-label": "Lien du secret" }, text: result.link });
  const selectLink = () => {
    const range = document.createRange();
    range.selectNodeContents(link);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
  const copy = copyButton("Copier le lien", () => result.link, selectLink);
  copy.element.classList.replace("button--secondary", "button--primary");
  const again = button({ label: "Nouveau secret", variant: "quiet", onClick: startOver });
  return h(
    "section",
    { class: "screen" },
    heading("Le lien est prêt.", "Il s'ouvrira une seule fois, puis s'effacera."),
    h("div", { class: "pli pli--frame" }, link),
    h("div", { class: "actions" }, copy.element, again.element),
    h(
      "div",
      { class: "facts" },
      h("p", { text: `Sans ouverture, il expire le ${formatDate(result.expiresAt)}.` }),
      result.hasPassphrase
        ? h("p", { text: "Donnez la phrase de passe par un autre moyen que le lien : jamais dans le même message." })
        : null,
    ),
  );
}
