import { defineConfig } from "vitest/config";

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
