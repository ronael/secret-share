/** L'outil en ligne de commande : ce qu'on y tape, à qui il parle, ce qu'il écrit (THREAT-MODEL.md, S6). */
import type { Sabotage } from "./sabotage";

export default [
  // I42 : un secret ne s'affiche ni quand on le tape, ni dans un message.
  {
    title: "Répète une option inconnue faite de lettres et de tirets",
    breaks: "I42",
    file: "src/cli/arguments.ts",
    before: "isCutShort(rawName) ? rawName : null",
    after: "/^--?[a-z-]+$/i.test(rawName) ? rawName : null",
    caughtBy: "test/node/cli/arguments.test.ts",
  },
  {
    title: "Ne reconnaît une phrase de passe collée à « -p » qu'après un « = »",
    breaks: "I42",
    file: "src/cli/arguments.ts",
    before: String.raw`/^-p(?!e(?:\d+[hd])?$)./`,
    after: "/^-p=./",
    caughtBy: "test/node/cli/arguments.test.ts",
  },
] satisfies Sabotage[];
