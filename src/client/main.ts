/**
 * Point d'entrée du navigateur et seul lieu d'assemblage : il lit l'adresse,
 * construit les adaptateurs, relie les cas d'usage aux stores et monte l'écran.
 */
import { parseLinkFragment } from "../crypto";
import { projectConfig } from "../project/config/index";
import { mountHomePage } from "./app/home-page";
import { mountShell } from "./app/shell";
import { HttpSecretUploader } from "./features/create/adapters/http-uploader";
import { createCreateStore } from "./features/create/store";
import { createSecret } from "./features/create/usecases/create-secret";
import { mountCreatePage } from "./features/create/view";
import { HttpSecretFetcher } from "./features/open/adapters/http-fetcher";
import { createOpenStore } from "./features/open/store";
import { unsealSecret } from "./features/open/usecases/open-secret";
import { mountOpenPage } from "./features/open/view";

// La clé est dans le fragment : on la lit, puis on la retire aussitôt de la
// barre d'adresse et de l'historique de l'onglet.
const fragment = window.location.hash;
if (fragment !== "") window.history.replaceState(null, "", window.location.pathname + window.location.search);

// Un autre lien collé dans cet onglet ne change que le fragment : le navigateur
// ne recharge pas la page. On la recharge pour le lire et le retirer pareil.
window.addEventListener("hashchange", () => window.location.reload());

const root = document.getElementById("app");
if (root === null) throw new Error("Élément #app introuvable");
const main = mountShell(root);

if (window.location.pathname === projectConfig.paths.create) {
  const uploader = new HttpSecretUploader();
  const origin = window.location.origin;
  mountCreatePage(main, createCreateStore((content, options) => createSecret(uploader, content, { ...options, origin })));
} else if (fragment !== "") {
  const link = parseLinkFragment(fragment);
  const fetcher = new HttpSecretFetcher();
  const unseal = link === null ? null : (passphrase: string | null) => unsealSecret(fetcher, link, passphrase);
  mountOpenPage(main, createOpenStore(unseal, link?.hasPassphrase ?? false));
} else {
  mountHomePage(main);
}
