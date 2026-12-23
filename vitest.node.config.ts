import { defineConfig } from "vitest/config";

// Chiffrement, configuration et frontières : Node suffit, sans réseau.
// Le chiffrement tourne ici et non dans workerd, qui plafonne PBKDF2 sous les
// 600 000 itérations utilisées par les navigateurs.
export default defineConfig({
  test: {
    name: "node",
    environment: "node",
    include: ["test/node/**/*.test.ts"],
    // Les cas que les tests tirent au hasard : voir test/shared/dice.ts.
    provide: { seed: Number(process.env.SEED ?? 1), draws: Number(process.env.DRAWS ?? 150) },
  },
});
