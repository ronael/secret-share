import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const replay = (file: string) => fileURLToPath(new URL(`test/server/replay/${file}`, import.meta.url));

// Le service sans Cloudflare (src/server). Les tests du Worker y sont rejoués tels quels : les mêmes
// attentes, sur Node, SQLite et des fichiers. Sauf ceux du tableau de bord, qui n'y existe pas, et
// celui des fonctions propres au runtime de Cloudflare (base64url).
export default defineConfig({
  resolve: { alias: { "cloudflare:workers": replay("cloudflare-workers.ts"), "cloudflare:test": replay("cloudflare-test.ts") } },
  test: {
    name: "server",
    environment: "node",
    include: ["test/worker/**/*.test.ts", "test/server/**/*.test.ts"],
    exclude: ["test/worker/{base64url,cbor,challenge,dashboard,entrance,passkey}.test.ts"],
    setupFiles: [replay("host.ts"), "test/worker/setup.ts"],
    // Le service parle la langue du système. Ici, la même sur toutes les machines, pour les phrases que les tests recopient.
    env: { LC_ALL: "fr_FR.UTF-8" },
    // Un service démarre, écrit et s'arrête pour de bon : sur une machine chargée, cela prend le temps qu'il faut.
    testTimeout: 60_000,
    expect: { poll: { timeout: 10_000 } },
    // Comme vitest.worker.config.ts : les suites que test/worker/model.test.ts tire au hasard.
    provide: { seed: Number(process.env.SEED ?? 1), draws: Number(process.env.DRAWS ?? 100) },
  },
});
