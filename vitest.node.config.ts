import { defineConfig } from "vitest/config";

// Un hook git, ou « git rebase --exec », dit à ce qu'il lance où est le vrai dépôt (GIT_DIR). Plusieurs tests s'en font un à
// eux : leurs commandes git agiraient sur celui-là.
for (const name of Object.keys(process.env)) if (name.startsWith("GIT_")) delete process.env[name];

// Chiffrement, configuration et frontières : Node suffit, sans réseau.
// Le chiffrement tourne ici et non dans workerd, qui plafonne PBKDF2 sous les
// 600 000 itérations utilisées par les navigateurs.
export default defineConfig({
  test: {
    name: "node",
    environment: "node",
    include: ["test/node/**/*.test.ts"],
    // Une machine occupée à autre chose rend un test lent, pas faux : seul un test bloqué doit échouer ici.
    testTimeout: 30_000,
  },
});
