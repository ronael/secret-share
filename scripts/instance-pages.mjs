// Les pages d'un site installé chez soi, écrites au démarrage de son service, avec ses réglages.
// scripts/build-server.mjs en fait dist/server/pages.mjs, à part du service : React ne sert que là.
// Il y pose aussi le modèle des pages, et les attributs qui mènent au script et à la feuille de style.
/* global TEMPLATE, SCRIPT, STYLE */
import { isTextPage, renderPage } from "../src/client/plain.tsx";
import { instance } from "../src/server/instance.ts";
import { writtenPages } from "./pages.mjs";

/** Ce que le script lit en arrivant (src/client/core/instance.ts). Un navigateur n'exécute pas ce bloc : la CSP le laisse. */
const settings = `<script type="application/json" id="instance">${JSON.stringify(instance).replaceAll("<", "\\u003c")}</script>`;

export const pages = writtenPages({ template: TEMPLATE, script: SCRIPT, style: STYLE, settings: [settings], isTextPage, renderPage });
