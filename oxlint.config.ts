// Règles de code du projet, pour tout le monde, humain ou IA : `pnpm lint` finit sans erreur ni
// avertissement. Une exception tient sur une ligne, nomme sa règle et donne sa raison après « -- » ;
// devenue inutile, elle fait échouer le lint.
import sonarjs from "eslint-plugin-sonarjs";
import { defineConfig } from "oxlint";

/**
 * Dette relevée le 22 décembre 2026, à l'arrivée de SonarJS : des fonctions trop longues à
 * suivre, des conditions imbriquées dans le rendu. À résorber écran par écran, rendu vérifié.
 * Ces listes ne s'allongent pas : tout autre fichier suit les deux règles.
 */
const TOO_COMPLEX = [
  "scripts/live-check.mjs",
  "src/client/features/create/components/Composer.tsx",
  "src/client/features/create/store.ts",
  "src/client/features/landing/components/CipherField.tsx",
  "src/client/features/landing/components/StepScene.tsx",
  "src/client/features/open/components/Envelope.tsx",
  "src/client/features/open/components/FilePanel.tsx",
  "src/client/features/open/store.ts",
  "src/worker/index.ts",
];
const NESTED_CONDITIONS = [
  "src/client/design-system/ActionBar.tsx",
  "src/client/features/create/components/Composer.tsx",
  "src/client/features/create/components/CreatePanel.tsx",
  "src/client/features/landing/components/StepScene.tsx",
  "src/client/features/open/components/Envelope.tsx",
  "src/client/features/open/components/FilePanel.tsx",
  "src/client/features/open/components/TextPanel.tsx",
];

export default defineConfig({
  plugins: ["typescript", "unicorn", "oxc", "react", "import", "vitest"],
  // Ce qui est faux, puis ce qui le devient souvent. Le style reste affaire de relecture.
  categories: {
    correctness: "error",
    suspicious: "error",
  },
  // Les règles de SonarQube pour JavaScript et TypeScript, dont celles de sécurité : secret écrit
  // en dur, hasard prévisible, chiffrement ou hachage faibles, code évalué, adresse en clair…
  // oxlint les fait tourner lui-même : ESLint ne lit pas encore le TypeScript 7 du projet.
  jsPlugins: ["./scripts/sonarjs-for-oxlint.mjs"],
  rules: {
    ...sonarjs.configs.recommended.rules,
    "react/rules-of-hooks": "error",
    "react/exhaustive-deps": "error",
    "react/jsx-key": "error",
    "react/no-danger": "error",
    // Une console finit dans un journal, une capture ou la conversation d'un agent : ni lien, ni clé, ni
    // identifiant n'y a sa place, même « le temps de déboguer ».
    "no-console": "error",
    // Le JSX passe par le runtime automatique : React n'a pas à être importé.
    "react/react-in-jsx-scope": "off",
    // Règles du React Compiler, que le projet n'utilise pas. Un effet peut dépendre d'une valeur
    // qu'il ne lit pas, pour se rejouer quand elle change (refaire trembler le champ à chaque
    // essai faux) ; un ref lu au rendu sert de drapeau « première vue ».
    "react/exhaustive-effect-dependencies": "off",
    "react/refs": "off",
    "react/set-state-in-effect": "off",
    // Vitest accepte un message en second argument : expect(valeur, "fichier fautif").
    "vitest/valid-expect": ["error", { maxArgs: 2 }],
    // Une fonction posée près de son seul usage se lit mieux, même si elle pourrait remonter.
    "unicorn/consistent-function-scoping": "off",
  },
  overrides: [
    {
      // Les tests ne passent dans leurs expressions régulières que nos propres fichiers. Ceux de la
      // limite par adresse ont besoin d'adresses : celles des plages réservées à la documentation.
      files: ["test/**"],
      rules: {
        "sonarjs/super-linear-regex": "off",
        "sonarjs/no-hardcoded-ip": "off",
        "no-console": "off",
      },
    },
    {
      // Les scripts tournent sur le poste de qui les lance, avec ses outils (git, gpg, gh, pnpm)
      // installés où il veut : ils viennent de son PATH. Le seul qui touche au jeton, `security`,
      // est appelé par son chemin complet. Et ils parlent à cette personne : c'est leur console.
      files: ["scripts/**"],
      rules: { "sonarjs/no-os-command-from-path": "off", "no-console": "off" },
    },
    { files: TOO_COMPLEX, rules: { "sonarjs/cognitive-complexity": "off" } },
    { files: NESTED_CONDITIONS, rules: { "sonarjs/no-nested-conditional": "off" } },
  ],
  ignorePatterns: ["dist/**", "worker-configuration.d.ts", "dashboard-configuration.d.ts"],
});
