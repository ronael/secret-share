import type { Sabotage } from "./sabotage";

/** Le tableau de bord privé, et les deux scripts qui l'accompagnent. */
export default [
  // Une signature qui n'ouvre que si tout y est.
  {
    title: "Ne plus demander de reconnaître la personne à l'entrée, que son gestionnaire a déjà reconnue",
    breaks: "I37",
    file: "src/dashboard/client/features/entrance/adapters/browser-passkeys.ts",
    before: 'rpId, userVerification: "preferred" };',
    after: 'rpId, userVerification: "discouraged" };',
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
] satisfies Sabotage[];
