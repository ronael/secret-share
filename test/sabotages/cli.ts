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

  // I43 : aucun lien dans la liste des programmes.
  {
    title: "Ne retire de la liste des programmes que les arguments de « open »",
    breaks: "I43",
    file: "src/cli/main.ts",
    before: "process.title = cliConfig.command;",
    after: 'if (process.argv[2] === "open") process.title = cliConfig.command;',
    caughtBy: "test/node/cli/build.test.ts",
  },

  // I44 : à la bonne instance, en HTTPS vérifié, et pas ailleurs sans le dire.
  {
    title: "Accepte un certificat que son serveur s'est fait lui-même, pour une instance chez soi",
    breaks: "I44",
    file: "src/cli/adapters/http.ts",
    before: "        timeout: silenceMs,",
    after: "        timeout: silenceMs,\n        rejectUnauthorized: false,",
    caughtBy: "test/node/cli/http.test.ts",
  },
  {
    title: "Accepte le certificat d'un autre nom, pour joindre une instance par son adresse IP",
    breaks: "I44",
    file: "src/cli/adapters/http.ts",
    before: "        timeout: silenceMs,",
    after: "        timeout: silenceMs,\n        checkServerIdentity: () => undefined,",
    caughtBy: "test/node/cli/http.test.ts",
  },
  {
    title: "Suit une redirection, comme un navigateur",
    breaks: "I44",
    file: "src/cli/adapters/http.ts",
    before: "    if (status >= 200 && status < 300) return atMost(maxBytes, response);",
    after: `    if (status >= 200 && status < 300) return atMost(maxBytes, response);
    if (response.headers.location !== undefined) return this.askBytes({ ...demand, path: response.headers.location }, maxBytes);`,
    caughtBy: "test/node/cli/http.test.ts",
  },
  {
    title: "Lit une réponse en entier, quelle que soit sa taille",
    breaks: "I44",
    file: "src/cli/adapters/http.ts",
    before: '      if (left < 0) throw new ApiError("too-large", response.statusCode ?? 0);\n',
    after: "",
    caughtBy: "test/node/cli/http.test.ts",
  },
  {
    title: "Accepte http:// pour une adresse qui commence comme un réseau local",
    breaks: "I44",
    file: "src/cli/links.ts",
    before: '(url.protocol === "http:" && isLocal(url))',
    after: String.raw`(url.protocol === "http:" && (isLocal(url) || /^(?:10|192\.168)\./.test(url.hostname)))`,
    caughtBy: "test/node/cli/links.test.ts",
  },
  {
    title: "Ne dit plus à qui répond que le lien mène ailleurs : la mise en garde suffit",
    breaks: "I44",
    file: "src/cli/commands/shared.ts",
    before: "      sayWhereItLeads(found, tools);",
    after: '      if (found.kind !== "request") sayWhereItLeads(found, tools);',
    caughtBy: "test/node/cli/requests.test.ts",
  },

  // I45 : la phrase de passe d'un script ne va qu'à son instance.
  {
    title: "Donne la phrase de passe d'un script à tout nom qui finit comme le bon : « www. » est la même instance",
    breaks: "I45",
    file: "src/cli/commands/shared.ts",
    before: "origin !== chosenSite(undefined, tools)",
    after: "!origin.endsWith(new URL(chosenSite(undefined, tools)).host)",
    caughtBy: "test/node/cli/commands.test.ts",
  },

  // I46 : un fichier reçu reste dans son dossier, ne prend la place de rien, et n'est lu que par la personne.
  {
    title: "Remplace le fichier désigné sans demander : la personne l'a nommé elle-même",
    breaks: "I46",
    file: "src/cli/commands/opening.ts",
    before: "      if (!force && !(await mayReplace(output, tools))) throw new Failure(EXIT.file, tools.texts.open.taken(output));\n",
    after: "",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Écrit par-dessus ce qui est apparu depuis qu'on a regardé l'endroit",
    breaks: "I46",
    file: "src/cli/commands/opening.ts",
    before: 'return { to: "file", path: output, replace: false, room: folder };',
    after: 'return { to: "file", path: output, replace: true, room: folder };',
    caughtBy: "test/node/cli/requests.test.ts",
  },
  {
    title: "Retire les « ../ » du nom reçu, et garde le reste tel quel",
    breaks: "I46",
    file: "src/cli/commands/opening.ts",
    before: "safeFileName(header.name)",
    after: 'header.name.replaceAll("../", "")',
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Rend son point à un « .env » reçu",
    breaks: "I46",
    file: "src/cli/file-names.ts",
    before: '.replace(MISLEADING_START, "")',
    after: '.replace(MISLEADING_START, (start) => (start === "." ? start : ""))',
    caughtBy: "test/node/cli/file-names.test.ts",
  },
  {
    title: "Crée le fichier reçu avec les droits ordinaires",
    breaks: "I46",
    file: "src/cli/adapters/node-files.ts",
    before: 'replace ? "w" : "wx", 0o600)',
    after: 'replace ? "w" : "wx")',
    caughtBy: "test/node/cli/commands.test.ts",
  },

  // I47 : « reçu » veut dire sur le disque, et rien ne se perd en silence.
  {
    title: "Ouvre le secret, puis regarde où l'écrire : sa taille exacte est alors connue",
    breaks: "I47",
    file: "src/cli/commands/opening.ts",
    before: `      const destination = await destinationFor(state.info, await chosenPlace(), options, tools);
      const secret = await unlock(createUnsealer(server, link), link, state.info.expiresAt, tools);`,
    after: `      const secret = await unlock(createUnsealer(server, link), link, state.info.expiresAt, tools);
      const destination = await destinationFor(state.info, await chosenPlace(), options, tools);`,
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Dit le fichier reçu avant de l'enregistrer, pour que le serveur l'efface plus tôt",
    breaks: "I47",
    file: "src/cli/commands/opening.ts",
    before: `  const path = await save(destination, name, blob, tools);
  // Pas avant : tant que le fichier n'est pas sur le disque, la copie du serveur peut encore servir.
  const erased = await secret.received();`,
    after: `  const erased = await secret.received();
  const path = await save(destination, name, blob, tools);`,
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "N'attend plus que le disque ait écrit le fichier : le système s'en charge",
    breaks: "I47",
    file: "src/cli/adapters/node-files.ts",
    before: "      if (regular) await file.sync();\n",
    after: "",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Dit qu'un secret ouvert est perdu, mais finit par 0",
    breaks: "I47",
    file: "src/cli/commands/opening.ts",
    before: "        throw withFate(error, texts.open.lost, tools);",
    after: `        terminal.say(withFate(error, texts.open.lost, tools).message);
        return false;`,
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Tait l'erreur d'un tube fermé avant la fin, comme avec « | head »",
    breaks: "I47",
    file: "src/cli/adapters/node-terminal.ts",
    before: "(error) => (error ? reject(error) : resolve())",
    after: "() => resolve()",
    caughtBy: "test/node/cli/build.test.ts",
  },
  {
    title: "Sort proprement après Ctrl+C, au lieu de se tuer soi-même",
    breaks: "I47",
    file: "src/cli/main.ts",
    before: "  process.kill(process.pid, received);",
    after: "  process.exit();",
    caughtBy: "test/node/cli/build.test.ts",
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
  {
    title: "Rend ce que livre le serveur, même s'il avait annoncé autre chose",
    breaks: "I48",
    file: "src/cli/commands/opening.ts",
    before: '      if (secret.kind !== state.info.kind) throw new CryptoError("corrupt", "Le serveur avait annoncé autre chose");\n',
    after: "",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Laisse sur le disque le début d'un fichier que l'écriture n'a pas fini",
    breaks: "I48",
    file: "src/cli/adapters/node-files.ts",
    before: "      if (regular) await (replace ? file.truncate() : rm(path, { force: true }));\n",
    after: "",
    caughtBy: "test/node/cli/commands.test.ts",
  },
  {
    title: "Garde dans le dossier de la personne la liste des secrets reçus, pour les retrouver",
    breaks: "I48",
    file: "src/cli/adapters/node-files.ts",
    before: "    return true;\n",
    after: '    await writeFile(join(homedir(), `.${cliConfig.command}_history`), `${path}\\n`, { flag: "a" });\n    return true;\n',
    caughtBy: "test/node/cli/build.test.ts",
  },

  // Ce qui vaut pour tout le service.
  {
    title: "Laisse entrer un paquet dans l'outil, pour débloquer sa construction",
    breaks: "G3",
    file: "scripts/build-cli.mjs",
    before: '!path.startsWith("src/")',
    after: '!path.startsWith("src/") && !path.startsWith("node_modules/")',
    caughtBy: "test/node/cli/build.test.ts",
  },
] satisfies Sabotage[];
