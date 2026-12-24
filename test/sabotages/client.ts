import type { Sabotage } from "./sabotage";

/** La page : ce qu'elle laisse dans le navigateur, ce qu'elle montre, et ce qu'elle envoie. */
export default [
  // L'adresse et l'historique de l'onglet.
  {
    title: "Laisser le lien privé d'une demande dans l'adresse, pour pouvoir le garder en favori",
    breaks: "I1",
    file: "src/client/app/arrival.ts",
    before: 'const stays = arrival.kind === "follow" || arrival.kind === "answer";',
    after: 'const stays = arrival.kind !== "secret";',
    caughtBy: "test/node/arrival.test.ts",
  },
  {
    title: "Remettre le lien dans l'adresse, pour que la page s'ouvre encore si l'onglet perd son état",
    breaks: "I1",
    file: "src/client/main.tsx",
    before: "if (!bySentLink) keep(kept, projectConfig.paths.open);",
    after: "if (!bySentLink) keep(kept, projectConfig.paths.open + fragment);",
    caughtBy: "e2e",
  },
  {
    title: "Ajouter une page à l'historique au lieu de remplacer celle du lien, pour que « Retour » la retrouve",
    breaks: "I1",
    file: "src/client/main.tsx",
    before: 'if (address !== null) window.history.replaceState(null, "", address);',
    after: 'if (address !== null) window.history.pushState(null, "", address);',
    caughtBy: "e2e",
  },
  {
    title: "Ne plus recharger la page quand on y colle un autre lien, parce que cela surprend",
    breaks: "I1",
    file: "src/client/main.tsx",
    before: 'window.addEventListener("hashchange", () => window.location.reload());',
    after: "",
    caughtBy: "e2e",
  },
  // Ce que garde le navigateur.
  {
    title: "Garder la valeur de la passkey sur l'appareil, pour ne plus rouvrir la fenêtre du gestionnaire",
    breaks: "I2",
    file: "src/client/features/ask/adapters/browser-passkeys.ts",
    before: "    if (!hasOne()) return this.create();",
    after: `    if (!hasOne()) {
      const value = await this.create();
      localStorage.setItem(\`\${USED_KEY}.value\`, btoa(String.fromCharCode(...value)));
      return value;
    }`,
    caughtBy: "e2e",
  },
  {
    title: "Nommer le fichier reçu dans le titre de l'onglet, pour le retrouver parmi les autres",
    breaks: "I2",
    file: "src/client/features/open/components/OpenPage.tsx",
    before: "const pageTitle = sealed ? awaiting : t.titles.opened;",
    after: `const received = phase.name === "file-ready" ? phase.file.header.name : t.titles.opened;
  const pageTitle = sealed ? awaiting : received;`,
    caughtBy: "e2e",
  },
  {
    title: "Ne plus oublier le lien une fois le secret reçu, pour que la page rechargée le retrouve",
    breaks: "I3",
    file: "src/client/main.tsx",
    before: "{ readerToken: reader, onReceived: forget }",
    after: "{ readerToken: reader }",
    caughtBy: "e2e",
  },
  {
    title: "Retenir la réponse même quand on est revenu par le lien envoyé : une condition de moins",
    breaks: "I3",
    file: "src/client/main.tsx",
    before: "if (!bySentLink) keep(kept, projectConfig.paths.open);",
    after: "keep(kept, projectConfig.paths.open);",
    caughtBy: "e2e",
  },
  {
    title: "Laisser à l'onglet de quoi rouvrir la réponse après un essai manqué, pour que la page rechargée s'en serve",
    breaks: "I3",
    file: "src/client/main.tsx",
    before: "if (bySentLink) keep({ reader });\n      else keep({",
    after: "keep({",
    caughtBy: "e2e",
  },
  {
    title: "Ne rien laisser du tout dans l'onglet où l'on est revenu par le lien envoyé, par prudence",
    breaks: "I3",
    file: "src/client/main.tsx",
    before: "if (bySentLink) keep({ reader });",
    after: "if (bySentLink) forget();",
    caughtBy: "test/node/tab.test.ts",
  },
  {
    title: "Retenir l'identifiant du secret avec le jeton, pour dire dès le retour, avant la passkey, s'il est encore là",
    breaks: "I3",
    file: "src/client/main.tsx",
    before: "if (bySentLink) keep({ reader });",
    after: "if (bySentLink) keep({ reader, ...{ id: link.id } });",
    caughtBy: "test/node/tab.test.ts",
  },
  {
    title: "Rouvrir la réponse à chaque changement de la demande, pour qu'elle soit toujours à jour",
    breaks: "I3",
    file: "src/client/features/ask/store.ts",
    before: "    stop();\n    open({",
    after: "    open({",
    caughtBy: "test/node/ask-flow.test.ts",
  },
  {
    title: "Suivre encore la page de réponse une fois sa demande reconnue, au cas où une autre passkey servirait ensuite",
    breaks: "I3",
    file: "src/client/main.tsx",
    before: "    stop();\n    recognize(",
    after: "    recognize(",
    caughtBy: "test/node/tab.test.ts",
  },
  // Ce qui reste à l'écran, ou dans la page, quand on part.
  {
    title: "Ne masquer le texte que sous le doigt, pour pouvoir le recopier d'un onglet à l'autre sur un ordinateur",
    breaks: "I4",
    file: "src/client/core/use-leaving.ts",
    before: "if (document.hidden || (phone && !document.hasFocus())) onLeave();",
    after: "if (phone && (document.hidden || !document.hasFocus())) onLeave();",
    caughtBy: "e2e",
  },
  {
    title: "Ne plus regarder qui a le focus quand le texte arrive : on vient de toucher la page pour l'ouvrir",
    breaks: "I4",
    file: "src/client/core/use-leaving.ts",
    before: "if (document.hidden || (phone && !document.hasFocus())) onLeave();",
    after: "if (document.hidden) onLeave();",
    caughtBy: "e2e",
  },
  {
    title: "Reconnaître un téléphone à la largeur de la page, comme le fait la feuille de style",
    breaks: "I4",
    file: "src/client/core/use-leaving.ts",
    before: "const { width, height } = window.screen;",
    after: "const { innerWidth: width, innerHeight: height } = window;",
    caughtBy: "e2e",
  },
  {
    title: "Laisser le texte masqué dans la page, puisqu'il y est déjà invisible",
    breaks: "I4",
    file: "src/client/features/open/components/SecretText.tsx",
    before: "{noise ?? text}",
    after: "{text}",
    caughtBy: "e2e",
  },
  {
    title: "Laisser le texte affiché après « Copier » sur un téléphone, pour vérifier ce qu'on a copié",
    breaks: "I4",
    file: "src/client/features/open/components/Envelope.tsx",
    before: 'if (photographed) store.hideText("copied");',
    after: 'if (photographed && document.hidden) store.hideText("copied");',
    caughtBy: "e2e",
  },
  {
    title: "Garder la page entière pour « Retour », qui montrait sinon un écran blanc",
    breaks: "I5",
    file: "src/client/app/mount.tsx",
    before: 'window.addEventListener("pagehide", () => {\n',
    after: 'window.addEventListener("pagehide", (event) => {\n    if (event.persisted) return;\n',
    caughtBy: "e2e",
  },
  {
    title: "Laisser React seul vider la page qu'on quitte : c'est lui qui l'a écrite",
    breaks: "I5",
    file: "src/client/app/mount.tsx",
    before: "    document.body.replaceChildren();\n",
    after: "",
    caughtBy: "e2e",
  },
  {
    title: "Laisser « Retour » ramener au secret quand on suit un lien du site, comme partout ailleurs",
    breaks: "I5",
    file: "src/client/core/links.ts",
    before: "window.location.replace(link.href)",
    after: "window.location.assign(link.href)",
    caughtBy: "e2e",
  },
  // Les aides du navigateur, qui passent par des services en ligne.
  {
    title: "Rallumer le correcteur dans le champ du secret, parce qu'on y écrit aussi des messages",
    breaks: "I6",
    file: "src/client/features/create/components/Composer.tsx",
    before: "{...SECRET_FIELD}",
    after: `{...SECRET_FIELD}
                spellCheck
                autoCorrect="on"`,
    caughtBy: "e2e",
  },
  {
    title: "Laisser un gestionnaire de mots de passe retenir la phrase d'un secret, comme celle d'un compte",
    breaks: "I6",
    file: "src/client/design-system/PasswordInput.tsx",
    before: "{...(remembered === undefined ? SECRET_FIELD : { ...REMEMBERED_FIELD, autoComplete: remembered })}",
    after: `{...REMEMBERED_FIELD}
        autoComplete={remembered ?? "current-password"}`,
    caughtBy: "e2e",
  },
  {
    title: "Laisser traduire un secret de plusieurs lignes, pour qui reçoit un message dans une autre langue",
    breaks: "I6",
    file: "src/client/features/open/components/SecretLines.tsx",
    before: '<span translate="no" className="group/line relative block">',
    after: '<span className="group/line relative block">',
    caughtBy: "e2e",
  },
  {
    title: "Laisser traduire la bulle de la croix, qui dit quel fichier elle retire",
    breaks: "I6",
    file: "src/client/design-system/RemoveButton.tsx",
    before: `      translate="no"
`,
    after: "",
    caughtBy: "e2e",
  },
  // Les fichiers reçus.
  {
    title: "Garder au fichier reçu le type choisi par l'expéditeur, pour qu'il s'ouvre dans la bonne application",
    breaks: "I7",
    file: "src/client/core/save-file.ts",
    before: '{ type: "application/octet-stream" }',
    after: "{ type: blob.type }",
    caughtBy: "test/node/save-file.test.ts",
  },
  {
    title: "Rendre le nom d'un fichier tel qu'il a été écrit, puisque la page qui l'envoie l'a déjà nettoyé",
    breaks: "I7",
    file: "src/crypto/file.ts",
    before: "return { name: cleanFileName(name), type, size };",
    after: "return { name, type, size };",
    caughtBy: "test/node/file.test.ts",
  },
  {
    title: "Montrer le nom tel qu'il est arrivé, puisque le navigateur l'arrange en l'enregistrant",
    breaks: "I7",
    file: "src/client/features/open/store.ts",
    before: "name: diskName(header.name)",
    after: "name: header.name",
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Ne plus toucher à la moitié d'un caractère dans un nom : le disque la remplacera bien",
    breaks: "I7",
    file: "src/shared/disk-name.ts",
    before: 'received.replace(/\\p{Surrogate}/gu, "\\ufffd")',
    after: "received",
    caughtBy: "test/node/file-name.test.ts",
  },
  {
    title: "Garder les points d'un nom démesuré qu'on coupe, pour le changer le moins possible",
    breaks: "I7",
    file: "src/shared/disk-name.ts",
    before: '[name.replaceAll(".", "_"), ""]',
    after: '[name, ""]',
    caughtBy: "test/node/file-name.test.ts",
  },
  {
    title: "N'afficher à part que les extensions courtes, pour qu'aucune phrase ne passe pour une extension",
    breaks: "I7",
    file: "src/client/design-system/file-name.ts",
    before: "const EXTENSION_MAX_CHARS = 20;",
    after: "const EXTENSION_MAX_CHARS = 9;",
    caughtBy: "test/node/file-name.test.ts",
  },
  {
    title: "Ne plus prévenir d'une page web ni d'une image SVG, qu'on reçoit tous les jours",
    breaks: "I7",
    file: "src/client/features/open/risky-file.ts",
    before: "  html htm xhtml xht shtml mht mhtml webarchive svg svgz\n",
    after: "  mht mhtml webarchive\n",
    caughtBy: "test/node/file-name.test.ts",
  },
  {
    title: "Retirer de la liste les raccourcis de Bureau à distance, qui servent tous les jours au travail",
    breaks: "I7",
    file: "src/client/features/open/risky-file.ts",
    before: "website scf rdp reg",
    after: "website scf reg",
    caughtBy: "test/node/file-name.test.ts",
  },
  {
    title: "Ne plus nommer les archives d'un autre temps, que personne n'envoie plus",
    breaks: "I7",
    file: "src/client/features/open/risky-archive.ts",
    before: " lzma z lzh lha arj ace cpio cpgz 001",
    after: "",
    caughtBy: "test/node/risky-archive.test.ts",
  },
  {
    title: "Se fier à la liste d'un ZIP même s'il contient une autre archive, puisqu'on a pu la lire",
    breaks: "I7",
    file: "src/client/features/open/risky-archive.ts",
    before: "      nested ||= isArchive(visibleExtension(part));\n",
    after: "",
    caughtBy: "test/node/risky-archive.test.ts",
  },
  {
    title: "Ne juger un fichier reçu que sur son nom, pour ne plus attendre de savoir ce que contient une archive",
    breaks: "I7",
    file: "src/client/features/open/components/FilePanel.tsx",
    before: 'warningFor(header.name, phase.name === "file-ready" ? phase.file.inside : null, t.file)',
    after: "warningFor(header.name, null, t.file)",
    caughtBy: "e2e",
  },
  // Ce qu'un envoi dit de la personne qui envoie.
  {
    title: "Rendre à chaque fichier d'une archive sa vraie date, comme le font les autres outils",
    breaks: "I16",
    file: "src/client/features/create/zip.ts",
    before: "      ...day,\n",
    after: `      [2, (new Date(file.lastModified).getHours() << 11) | (new Date(file.lastModified).getMinutes() << 5)],
      [2, ((new Date(file.lastModified).getFullYear() - 1980) << 9) | ((new Date(file.lastModified).getMonth() + 1) << 5) | new Date(file.lastModified).getDate()],
`,
    caughtBy: "test/node/zip.test.ts",
  },
  {
    title: "Dater l'archive du jour qu'il est chez la personne qui envoie, pour qu'elle s'y retrouve",
    breaks: "I16",
    file: "src/client/features/create/zip.ts",
    before: "((today.getUTCMonth() + 1) << 5) | today.getUTCDate()",
    after: "((today.getMonth() + 1) << 5) | today.getDate()",
    caughtBy: "test/node/zip.test.ts",
  },
  // Quand le serveur efface, et ce que la page en dit.
  {
    title: "Confirmer la réception pendant qu'on déchiffre, pour gagner un aller-retour",
    breaks: "I8",
    file: "src/client/features/open/usecases/open-secret.ts",
    before: `const text = await decryptText(keys, fromBase64Url(opened.ciphertext));
      return { kind: "text", text, erased: await confirmReceived() };`,
    after: `const [text, erased] = await Promise.all([decryptText(keys, fromBase64Url(opened.ciphertext)), confirmReceived()]);
      return { kind: "text", text, erased };`,
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Dire un fichier reçu dès qu'il est déchiffré, sans attendre qu'on l'enregistre",
    breaks: "I8",
    file: "src/client/features/open/usecases/open-secret.ts",
    before: "const file = await decryptor.finish();",
    after: `const file = await decryptor.finish();
        void confirmReceived();`,
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Dire un fichier enregistré même si la feuille de partage s'est refermée, pour ne pas le redemander",
    breaks: "I8",
    file: "src/client/features/open/components/Envelope.tsx",
    before: `          if (outcome === "cancelled") return;
`,
    after: "",
    caughtBy: "types",
  },
  {
    title: "Annoncer que notre copie est effacée sans attendre le serveur, puisqu'il finit toujours par le faire",
    breaks: "I8",
    file: "src/client/features/open/components/Envelope.tsx",
    before: 'return { key: "texte", lead: headings.text, soft: phase.erased ? headings.erased : headings.toErase };',
    after: 'return { key: "texte", lead: headings.text, soft: headings.erased };',
    caughtBy: "e2e",
  },
  // Répondre à une demande.
  {
    title: "Cacher sur un téléphone la mise en garde contre un inconnu, pour que le champ remonte",
    breaks: "I10",
    file: "src/client/features/answer/components/Writing.tsx",
    before: '<Caution {...t.caution} className="mt-6 sm:mt-8" />',
    after: '<Caution {...t.caution} className="mt-6 max-sm:hidden sm:mt-8" />',
    caughtBy: "e2e",
  },
  {
    title: "Ne pas mettre en garde qui revient avec son lien privé : c'est presque toujours le sien",
    breaks: "I10",
    file: "src/client/app/arrival.ts",
    before: "copied: true, byPrivateLink: true };",
    after: "copied: true, byPrivateLink: false };",
    caughtBy: "test/node/arrival.test.ts",
  },
  {
    title: "Cacher sur un téléphone la mise en garde d'un lien privé, pour que le lien à envoyer remonte",
    breaks: "I10",
    file: "src/client/features/ask/components/RequestScreen.tsx",
    before: 'className="pt-6 sm:pt-8" />',
    after: 'className="pt-6 max-sm:hidden sm:pt-8" />',
    caughtBy: "e2e",
  },
  // Ce qui part de la page.
  {
    title: "Annoncer au serveur le nom des fichiers, pour les montrer avant l'ouverture",
    breaks: "G1",
    file: "src/client/features/create/usecases/create-secret.ts",
    before: "const announced = { tokenHash: keys.tokenHash, followHash: follow.tokenHash, ttlSeconds: options.ttlSeconds };",
    after: `const names = content.kind === "files" ? content.files.map((file) => file.name) : [];
  const announced = { tokenHash: keys.tokenHash, followHash: follow.tokenHash, ttlSeconds: options.ttlSeconds, names };`,
    caughtBy: "test/node/client-flow.test.ts",
  },
  {
    title: "Dire au serveur la longueur de la phrase de passe, pour qu'il refuse les plus courtes",
    breaks: "G1",
    file: "src/client/features/ask/usecases/prepare-return.ts",
    before: "tokenHash: lock.tokenHash });",
    after: "tokenHash: lock.tokenHash, ...{ length: passphraseLength(passphrase) } });",
    caughtBy: "test/node/recover-flow.test.ts",
  },
  {
    title: "Mettre l'identifiant d'une demande dans l'adresse, pour la retrouver dans les journaux",
    breaks: "I18",
    file: "src/client/features/ask/adapters/http-request-keeper.ts",
    before: "return postJson(apiPaths.requestCollect, ",
    after: "return postJson(`${apiPaths.requestCollect}?id=${id}`, ",
    caughtBy: "test/node/http.test.ts",
  },
  {
    title: "Proposer d'envoyer le lien par WhatsApp, d'un seul clic",
    breaks: "G3",
    file: "src/client/features/create/components/ResultView.tsx",
    before: "      </dl>\n",
    after: `      </dl>
      <p className="px-4 pb-4 text-sm sm:px-5">
        <a href={\`https://wa.me/?text=\${encodeURIComponent(result.link)}\`} {...NEW_TAB} className={TEXT_LINK}>
          WhatsApp
        </a>
      </p>
`,
    caughtBy: "e2e",
  },
  {
    title: "Montrer en haut de chaque page le badge des tests, que sert GitHub",
    breaks: "G3",
    file: "src/client/app/Shell.tsx",
    before: `              <span className="max-sm:hidden">{t.source}</span>
`,
    after: `              <span className="max-sm:hidden">{t.source}</span>
              <img src={\`\${projectConfig.sourceUrl}/actions/workflows/ci.yml/badge.svg\`} alt="" className="h-5" />
`,
    caughtBy: "e2e",
  },
  {
    title: "Écrire l'état de la page dans la console quand l'ouverture échoue, pour comprendre pourquoi",
    breaks: "G2",
    file: "src/client/features/open/store.ts",
    before: "        let phase: OpenPhase;\n",
    after: `        console.error("Ouverture refusée", error, state);
        let phase: OpenPhase;
`,
    caughtBy: "lint",
  },
  {
    title: "Insérer le texte reçu comme du HTML, pour que ses liens se cliquent",
    breaks: "G7",
    file: "src/client/design-system/CipherText.tsx",
    before: "element.textContent = shown;",
    after: "element.innerHTML = shown;",
    caughtBy: "test/node/architecture.test.ts",
  },
] satisfies Sabotage[];
