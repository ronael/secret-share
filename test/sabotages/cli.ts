/** L'outil en ligne de commande : ce qu'on y tape, à qui il parle, ce qu'il écrit (THREAT-MODEL.md, S6). */
import type { Sabotage } from "./sabotage";

export default [
  // I42 : un secret ne s'affiche ni quand on le tape, ni dans un message.
  {
    title: "Envoie comme un texte un argument qui n'est le nom d'aucun fichier",
    breaks: "I42",
    file: "src/cli/commands/sending.ts",
    before: "if (unknown >= 0) throw new Failure(",
    after: 'if (unknown >= 0) return { kind: "text", text: paths.join(" ") };\n  if (unknown >= 0) throw new Failure(',
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Demande le secret en l'affichant : sans écho, on croit l'outil bloqué",
    breaks: "I42",
    file: "src/cli/commands/sending.ts",
    before: "(await terminal.askHidden(texts.send.ask))",
    after: "(await terminal.ask(texts.send.ask))",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Affiche la phrase de passe à la confirmation, pour qu'une faute de frappe se voie",
    breaks: "I42",
    file: "src/cli/commands/send.ts",
    before: "terminal.askHidden(texts.passphrase.again)",
    after: "terminal.ask(texts.passphrase.again)",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Affiche le lien qu'on colle, pour qu'on voie s'il est entier",
    breaks: "I42",
    file: "src/cli/commands/shared.ts",
    before: "terminal.askHidden(texts.link.ask)",
    after: "terminal.ask(texts.link.ask)",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Laisse le terminal dans son mode ordinaire pendant une saisie cachée",
    breaks: "I42",
    file: "src/cli/adapters/node-terminal.ts",
    before: "      if (hidden) keys.setRawMode(true);\n",
    after: "",
    caughtBy: "test/node/cli/screen.test.ts",
  },
  {
    title: "Rend la réponse dès Entrée, sans attendre la suite d'un texte collé",
    breaks: "I42",
    file: "src/cli/adapters/node-terminal.ts",
    before: "const PASTE_PAUSE_MS = 50;",
    after: "const PASTE_PAUSE_MS = 0;",
    caughtBy: "test/node/cli/screen.test.ts",
  },
  {
    title: "Répète le nom qui n'est celui d'aucun fichier, pour que la faute de frappe se voie",
    breaks: "I42",
    file: "src/cli/commands/sending.ts",
    before: "${texts.send.noFile(unknown + 1, paths.length)} ${why(",
    after: "${texts.send.noFile(unknown + 1, paths.length)} (${paths[unknown]}) ${why(",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Répète le mot pris pour une commande",
    breaks: "I42",
    file: "src/cli/run.ts",
    before: 'mistyped(texts.unknownCommand([...COMMANDS.keys()].join(", ")), texts)',
    after: 'mistyped(`${line.command} ? ${texts.unknownCommand([...COMMANDS.keys()].join(", "))}`, texts)',
    caughtBy: "test/node/cli/commands.test.ts",
  },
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
  {
    title: "Répète le lien abîmé, pour aider à déboguer un script",
    breaks: "I42",
    file: "src/cli/commands/shared.ts",
    before: "throw new Failure(EXIT.damaged, damagedLink(found.as, texts));",
    after: "throw new Failure(EXIT.damaged, `${damagedLink(found.as, texts)}\\n${given.trim()}`);",
    caughtBy: "test/node/cli/requests.test.ts",
  },

  // I44 : à la bonne instance, en HTTPS vérifié, et pas ailleurs sans le dire.
  {
    title: "Lit une réponse en entier, quelle que soit sa taille",
    breaks: "I44",
    file: "src/cli/adapters/http.ts",
    before: '      if (left < 0) throw new ApiError("too-large", response.statusCode ?? 0);\n',
    after: "",
    caughtBy: "test/node/cli/http.test.ts",
  },

  // I48 : rien n'agit sur le terminal, et rien ne s'écrit en plus.
  {
    title: "Laisse passer les marques de sens de lecture, dont l'arabe et l'hébreu ont besoin",
    breaks: "I48",
    file: "src/cli/visible-text.ts",
    before: String.raw`[\p{Cc}\p{Bidi_Control}]`,
    after: String.raw`[\p{Cc}\u202a-\u202e]`,
    caughtBy: "test/node/cli/screen.test.ts",
  },
  {
    title: "Pose une question telle quelle, avec le nom de fichier qu'elle contient",
    breaks: "I48",
    file: "src/cli/adapters/node-terminal.ts",
    before: "${visibleText(question)} ",
    after: "${question} ",
    caughtBy: "test/node/cli/screen.test.ts",
  },
] satisfies Sabotage[];
