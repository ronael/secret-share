import type { DecryptedFile } from "../../../crypto";
import { formatPercent, formatSize } from "../../core/format";
import { button, copyButton, field, heading, notice, progress, SECRET_INPUT_ATTRS } from "../../design-system/components";
import { h } from "../../design-system/dom";
import { icon } from "../../design-system/icons";
import { swap } from "../../design-system/motion";
import type { OpenPhase, OpenState, OpenStore, SealedProblem } from "./store";

function sealedProblemMessage(problem: SealedProblem, attemptsLeft: number | null): string {
  switch (problem) {
    case "passphrase-required":
      return "Saisissez la phrase de passe que l'on vous a donnée.";
    case "bad-passphrase":
      return attemptsLeft === 1
        ? "Phrase de passe incorrecte. Encore 1 essai avant que le secret soit effacé."
        : `Phrase de passe incorrecte. Encore ${attemptsLeft ?? "quelques"} essais avant que le secret soit effacé.`;
    case "network":
      return "Le serveur ne répond pas. Vérifiez votre connexion, puis réessayez.";
  }
}

/** Enregistre le fichier déchiffré sur l'appareil, sans jamais l'ouvrir dans la page. */
function saveFile(file: DecryptedFile): void {
  const url = URL.createObjectURL(new Blob([file.blob], { type: "application/octet-stream" }));
  const anchor = h("a", { attrs: { href: url, download: file.header.name || "fichier" } });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Écran final, sans action possible : déjà ouvert, abîmé ou lien invalide. */
function endScreen(phase: Extract<OpenPhase, { name: "gone" | "corrupt" | "invalid-link" }>): HTMLElement {
  let title: HTMLHeadingElement;
  let advice: string;
  if (phase.name === "gone") {
    title =
      phase.reason === "too-many-attempts"
        ? heading("Ce secret a été effacé.", "Trop d'essais de phrase de passe.")
        : heading("Ce secret n'est plus disponible.", "Il a déjà été ouvert, ou il a expiré.");
    advice =
      phase.reason === "too-many-attempts"
        ? "Demandez à la personne qui vous l'a envoyé d'en créer un nouveau."
        : "Si vous ne l'avez pas ouvert vous-même, prévenez la personne qui vous l'a envoyé : quelqu'un d'autre a pu le lire.";
  } else if (phase.name === "corrupt") {
    title = heading("Ce secret ne peut pas être déchiffré.", "Il a peut-être été modifié en route.");
    advice = "Il a été effacé du serveur. Demandez à la personne qui vous l'a envoyé d'en créer un nouveau.";
  } else {
    title = heading("Ce lien est incomplet.", "Il manque une partie de l'adresse.");
    advice = "Vérifiez qu'il a été copié en entier, jusqu'au dernier caractère, puis ouvrez-le de nouveau.";
  }
  return h("section", { class: "screen" }, title, h("p", { class: "lead", text: advice }));
}

export function mountOpenPage(container: HTMLElement, store: OpenStore): void {
  const initial = store.get();
  if (initial.phase.name === "invalid-link") {
    container.replaceChildren(endScreen(initial.phase));
    return;
  }

  // --- Le pli, couvert de sa trame jusqu'à l'ouverture ---
  const content = h("div", { class: "pli__content" });
  const cover = h(
    "div",
    { class: "pli__cover", attrs: { "aria-hidden": "true" } },
    h("span", { class: "pli__seal" }, icon("lock")),
    h("span", { class: "pli__label", text: "Contenu scellé" }),
  );
  const card = h("div", { class: "pli", attrs: { "aria-live": "polite" } }, content, cover);

  // --- Formulaire d'ouverture ---
  const passphrase = h("input", {
    class: "input",
    attrs: { type: "text", ...SECRET_INPUT_ATTRS },
    on: { input: () => store.setPassphrase(passphrase.value) },
  });
  const passphraseField = initial.hasPassphrase
    ? field("Phrase de passe", passphrase, { hint: "La personne qui vous a envoyé le lien vous l'a donnée à part." })
    : null;
  const problem = notice("warning");
  const openButton = button({ label: "Afficher le secret", type: "submit", icon: "lock" });
  const sealedForm = h(
    "form",
    {
      class: "stack",
      attrs: { novalidate: true },
      on: {
        submit: (event) => {
          event.preventDefault();
          void store.open();
        },
      },
    },
    passphraseField?.element,
    problem.element,
    h("div", { class: "actions" }, openButton.element),
    h("p", { class: "note", text: "Une seule lecture : une fois affiché, le secret est effacé du serveur." }),
  );

  const titleSlot = h("div", { class: "slot" }, heading("Vous avez reçu un secret.", "Il s'effacera dès qu'il sera lu."));
  const belowSlot = h("div", { class: "slot" }, sealedForm);
  const screen = h("section", { class: "screen" }, titleSlot, card, belowSlot);

  // --- Fichier : progression, puis enregistrement ---
  const fileName = h("p", { class: "file__name" });
  const fileMeta = h("p", { class: "file__meta" });
  const bar = progress();
  const filePanel = h(
    "div",
    { class: "file" },
    h("span", { class: "file__icon" }, icon("file")),
    h("div", { class: "file__text" }, fileName, fileMeta),
    h("div", { class: "file__progress" }, bar.element),
  );
  const retry = button({ label: "Reprendre le téléchargement", icon: "download", onClick: () => void store.retryDownload() });

  let opened = false;
  function openCard(revealed: HTMLElement): void {
    content.replaceChildren(revealed);
    if (opened) return;
    opened = true;
    card.classList.add("is-open");
    cover.addEventListener("transitionend", () => cover.remove(), { once: true });
    setTimeout(() => cover.remove(), 800);
  }

  function render(state: OpenState, previous: OpenState): void {
    const { phase } = state;
    const before = previous.phase;

    if (phase.name === "sealed" || phase.name === "opening") {
      const busy = phase.name === "opening";
      openButton.setBusy(busy, state.hasPassphrase ? "Vérification…" : "Ouverture…");
      passphrase.readOnly = busy;
      if (passphrase.value !== state.passphrase) passphrase.value = state.passphrase;
      const sealedProblem = phase.name === "sealed" ? phase.problem : null;
      if (sealedProblem !== null && phase.name === "sealed") {
        problem.show(sealedProblemMessage(sealedProblem, phase.attemptsLeft));
      } else {
        problem.hide();
      }
      // Le message au-dessus du bouton dit déjà quoi faire : le champ est seulement marqué.
      passphraseField?.setInvalid(sealedProblem === "passphrase-required" || sealedProblem === "bad-passphrase");
      if (sealedProblem === "bad-passphrase" && before.name === "opening") {
        passphrase.focus();
        passphrase.select();
      }
      return;
    }

    if (phase.name === "text" && before.name !== "text") {
      const text = h("pre", { class: "secret-text", text: phase.text });
      openCard(text);
      const select = () => {
        const range = document.createRange();
        range.selectNodeContents(text);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      };
      void swap(titleSlot, heading("Voici le secret.", "Il vient d'être effacé du serveur."));
      void swap(
        belowSlot,
        h(
          "div",
          { class: "stack" },
          h("div", { class: "actions" }, copyButton("Copier le secret", () => phase.text, select).element),
          h("p", { class: "note", text: "Copiez-le maintenant : il disparaîtra quand vous fermerez cette page." }),
        ),
      );
      return;
    }

    if (phase.name === "file-downloading" || phase.name === "file-failed") {
      const header = phase.header;
      fileName.textContent = header?.name || "Fichier chiffré";
      if (phase.name === "file-downloading") {
        const fraction = phase.size > 0 ? phase.received / phase.size : 0;
        // Avant l'en-tête, seule la taille chiffrée est connue : on n'affiche rien plutôt qu'un chiffre faux.
        fileMeta.textContent = header === null ? "\u00a0" : formatSize(header.size);
        bar.set("Déchiffrement", fraction, formatPercent(fraction));
      } else {
        fileMeta.textContent = "Téléchargement interrompu.";
      }
      openCard(filePanel);
      if (before.name !== phase.name) {
        if (phase.name === "file-downloading") {
          void swap(titleSlot, heading("Voici le fichier.", "Il vient d'être effacé du serveur."));
          void swap(belowSlot, h("p", { class: "note", text: "Déchiffrement sur votre appareil…" }));
        } else {
          void swap(
            belowSlot,
            h(
              "div",
              { class: "stack" },
              h("div", { class: "actions" }, retry.element),
              h("p", {
                class: "note",
                text: "La connexion a été coupée. Vous pouvez reprendre pendant quelques minutes ; ensuite, le fichier est effacé.",
              }),
            ),
          );
        }
      }
      return;
    }

    if (phase.name === "file-ready" && before.name !== "file-ready") {
      const file = phase.file;
      fileName.textContent = file.header.name || "Fichier sans nom";
      fileMeta.textContent = formatSize(file.header.size);
      filePanel.classList.add("is-complete");
      const save = button({ label: "Enregistrer le fichier", icon: "download", onClick: () => saveFile(file) });
      void swap(
        belowSlot,
        h(
          "div",
          { class: "stack" },
          h("div", { class: "actions" }, save.element),
          h("p", { class: "note", text: "Enregistrez-le maintenant : il disparaîtra quand vous fermerez cette page." }),
        ),
      ).then(() => save.element.focus());
      return;
    }

    if ((phase.name === "gone" || phase.name === "corrupt") && before.name !== phase.name) {
      const end = endScreen(phase);
      void swap(container, end).then(() => end.querySelector<HTMLElement>(".title")?.focus());
    }
  }

  container.replaceChildren(screen);
  render(initial, initial);
  store.subscribe(render);
}
