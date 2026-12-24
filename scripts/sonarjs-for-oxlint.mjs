// Les règles de SonarQube, telles qu'oxlint les fait tourner (oxlint.config.ts).
//
// Dix-sept d'entre elles commencent par regarder ce qu'importe le fichier, dont celle qui repère un hasard
// prévisible. SonarJS retient ces imports tant que l'objet « code source » est le même ; ESLint en donne un
// neuf à chaque fichier, oxlint 1.97 toujours le même. Les imports du premier fichier lu servaient donc à
// tous les autres, et ces règles se taisaient sans rien dire. On oublie ici, à chaque nouveau fichier, ce que
// SonarJS savait du précédent. test/node/guards.test.ts vérifie qu'une faute se voit dans n'importe quel
// fichier, et pas seulement dans le premier : le jour où l'un des deux outils se corrige, ce détour part.
import { createRequire } from "node:module";

const load = createRequire(import.meta.url);
const { rules, ...plugin } = load("eslint-plugin-sonarjs");
const { clearFileCaches } = load("eslint-plugin-sonarjs/cjs/helpers/module.js");

let reading = "";

function forgetful(rule) {
  return {
    ...rule,
    create(context) {
      if (context.filename !== reading) {
        reading = context.filename;
        clearFileCaches();
      }
      return rule.create(context);
    },
  };
}

export default { ...plugin, meta: { ...plugin.meta, name: "sonarjs" }, rules: Object.fromEntries(Object.entries(rules).map(([name, rule]) => [name, forgetful(rule)])) };
