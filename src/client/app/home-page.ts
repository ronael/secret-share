import { projectConfig } from "../../project/config/index";
import { heading } from "../design-system/components";
import { h } from "../design-system/dom";

/** Page d'accueil, quand on arrive sans lien : ce que fait le service, en trois étapes. */
export function mountHomePage(container: HTMLElement): void {
  const steps = [
    "Vous écrivez un secret ou choisissez un fichier. Il est chiffré sur votre appareil, avant tout envoi.",
    "Vous envoyez le lien. La clé de déchiffrement est dans le lien lui-même : le serveur ne la reçoit jamais.",
    "À la première ouverture, le contenu s'affiche, puis il est effacé du serveur. Le lien ne sert plus.",
  ];
  container.replaceChildren(
    h(
      "section",
      { class: "screen" },
      heading("Transmettre un secret, une seule fois.", "Le serveur ne peut pas le lire."),
      h("ol", { class: "steps" }, ...steps.map((step) => h("li", { class: "steps__item", text: step }))),
      h(
        "div",
        { class: "actions" },
        h("a", { class: "button button--primary", attrs: { href: projectConfig.paths.create } }, h("span", { class: "button__label", text: "Créer un secret" })),
      ),
      h("p", { class: "note", text: "La création est réservée aux personnes autorisées. Ouvrir un lien reçu ne demande aucun compte." }),
    ),
  );
}
