import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Le Worker et le Durable Object tournent dans le vrai runtime (workerd),
// avec un R2 et un stockage simulés, isolés par fichier de test.
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./test/worker/main.ts",
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        durableObjects: { DOORKEEPER: { className: "Doorkeeper", useSQLite: true } },
        bindings: {
          ACCESS_TEAM_DOMAIN: "test-team.cloudflareaccess.com",
          ACCESS_AUD: "test-audience",
          // Création ouverte sans Access, mais seulement pour les requêtes vers localhost.
          DEV_SKIP_ACCESS: "1",
          // Le runtime local ne gère pas les juridictions.
          DO_JURISDICTION: "none",
        },
      },
    }),
  ],
  test: {
    name: "worker",
    include: ["test/worker/**/*.test.ts"],
    setupFiles: ["test/worker/setup.ts"],
    // Une machine occupée à autre chose rend un test lent, pas faux : seul un test bloqué doit échouer ici.
    testTimeout: 30_000,
    // Les suites que test/worker/model.test.ts tire au hasard : la première graine, et leur nombre.
    provide: { seed: Number(process.env.SEED ?? 1), draws: Number(process.env.DRAWS ?? 100) },
  },
});
