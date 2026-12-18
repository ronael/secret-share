import { projectConfig } from "../../project/config/index";
import { h } from "../design-system/dom";
import { icon } from "../design-system/icons";

/** Cadre commun : nom du service, zone principale, rappel du principe. */
export function mountShell(root: HTMLElement): HTMLElement {
  const main = h("main", { class: "page__main", attrs: { id: "contenu" } });
  root.replaceChildren(
    h(
      "header",
      { class: "page__header" },
      h("p", { class: "brand" }, icon("seal", "icon brand__mark"), h("span", { text: projectConfig.name.display })),
    ),
    main,
    h(
      "footer",
      { class: "page__footer" },
      h("p", { text: "Chiffré sur votre appareil : le serveur ne voit jamais le contenu, ni la clé." }),
      projectConfig.sourceUrl === null
        ? null
        : h("p", {}, h("a", { attrs: { href: projectConfig.sourceUrl, rel: "noopener noreferrer" }, text: "Code source" })),
    ),
  );
  return main;
}
