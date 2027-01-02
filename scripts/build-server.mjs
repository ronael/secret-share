// Construit le service pour une machine ordinaire (dist/server), qui ne dépend que de Node : main.mjs, le
// service, et pages.mjs, qui écrit ses pages à son démarrage. Le Worker y est celui du site : seul le
// module que fournit Cloudflare est remplacé. Les fichiers qu'il sert (dist/server/site) viennent de build.mjs.
import { join } from "node:path";
import { build } from "esbuild";
import { commitOf } from "./commit.mjs";
import { say } from "./language.mjs";

/**
 * Met ce fichier à la place des faits du site officiel, que reprend `projectConfig`. Si l'échange n'a pas
 * eu lieu, la construction échoue : sans cela, un site porterait le nom et le contact d'un autre.
 * @returns {import("esbuild").Plugin}
 */
export const withInstance = (root, replacement) => ({
  name: "instance",
  setup({ onStart, onResolve, onEnd }) {
    const config = join(root, "src/project/config/index.ts");
    let swapped = false;
    onStart(() => {
      swapped = false;
    });
    onResolve({ filter: /^\.\/instance\.ts$/ }, ({ importer }) => {
      if (importer !== config) return undefined;
      swapped = true;
      return { path: join(root, replacement) };
    });
    onEnd(() => (swapped ? null : { errors: [{ text: say(`${replacement} n'a remplacé personne : ${config} n'importe plus « ./instance.ts ».`, `${replacement} replaced nothing: ${config} no longer imports "./instance.ts".`) }] }));
  },
});

/**
 * @param {string} root  la racine du dépôt
 * @param {{ template: string, script: string, style: string }} page  le modèle des pages, et les attributs qui mènent à leurs fichiers
 */
export async function buildServer(root, { template, script, style }) {
  /** @type {import("esbuild").BuildOptions} */
  const options = {
    absWorkingDir: root,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    charset: "utf8",
    logLevel: "warning",
    plugins: [withInstance(root, "src/server/instance.ts")],
  };
  await Promise.all([
    build({ ...options, entryPoints: ["src/server/main.ts"], outfile: "dist/server/main.mjs", alias: { "cloudflare:workers": "./src/server/workers.ts" } }),
    build({
      ...options,
      entryPoints: ["scripts/instance-pages.mjs"],
      outfile: "dist/server/pages.mjs",
      jsx: "automatic",
      // Lisible, il porterait le chemin de chaque paquet : le même commit donnerait d'autres octets là où
      // ils sont rangés autrement. Le service, lui, n'en emploie aucun, et main.mjs reste lisible.
      minify: true,
      define: {
        "process.env.NODE_ENV": '"production"',
        BUILD_COMMIT: JSON.stringify(commitOf(root)),
        TEMPLATE: JSON.stringify(template),
        SCRIPT: JSON.stringify(script),
        STYLE: JSON.stringify(style),
      },
    }),
  ]);
}
