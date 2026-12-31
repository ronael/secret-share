/** Les fautes du Worker et de ses objets : l'API, les délais, l'effacement, les plafonds, ce qui est gardé. */
import type { Sabotage } from "./sabotage";

export default [
  {
    title: "Laisse le navigateur garder une heure le fichier reçu, pour reprendre un téléchargement coupé",
    breaks: "I2",
    file: "src/worker/index.ts",
    before: `"Content-Type": "application/octet-stream" } });`,
    after: `"Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=3600" } });`,
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "Accepte aussi l'identifiant dans l'adresse, plus simple à essayer avec curl",
    breaks: "I18",
    file: "src/worker/http.ts",
    before: "request.headers.get(SECRET_ID_HEADER);",
    after: `request.headers.get(SECRET_ID_HEADER) ?? new URL(request.url).searchParams.get("id");`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Se fie à l'état du secret lu avant R2, sans le relire après",
    breaks: "I19",
    file: "src/worker/secret-box.ts",
    before: `ou l'échéance passer.
    const record = this.load();`,
    after: `ou l'échéance passer.
    const record = found;`,
    caughtBy: "test/worker/single-read.test.ts",
  },
  {
    title: "Vérifie que le fichier est encore dans R2 avant de l'ouvrir, comme pour un texte",
    breaks: "I19",
    file: "src/worker/secret-box.ts",
    before: `    if (record.kind === "text" && ciphertext === null) {`,
    after: `    const missing = record.kind === "text" ? ciphertext === null : (await this.env.BLOBS.head(record.key)) === null;
    if (missing) {`,
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "Attend quelques millisecondes avant de demander un texte à R2, pour étaler les rafales",
    breaks: "I19",
    file: "src/worker/secret-box.ts",
    before: `    if (record.state === "ready") this.save(record);
`,
    after: `    await scheduler.wait(5);
    if (record.state === "ready") this.save(record);
`,
    caughtBy: "test/worker/single-read.test.ts",
  },
  {
    title: "Laisse n'importe quelle page qui a le bon lien reprendre une ouverture interrompue",
    breaks: "I19",
    file: "src/worker/secret-box.ts",
    before: `function isOpenedBy(record: SecretRecord | null, reader: Uint8Array<ArrayBuffer>): record is OpenedRecord {
  return record?.state === "opened" && hasReader(record, reader);`,
    after: `function isOpenedBy(record: SecretRecord | null, _reader: Uint8Array<ArrayBuffer>): record is OpenedRecord {
  return record?.state === "opened";`,
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Fait attendre un dixième de seconde après un essai faux, contre la force brute",
    breaks: "I20",
    file: "src/worker/secret-box.ts",
    before: "    const attemptsLeft = record.attemptsLeft - 1;",
    after: `    await scheduler.wait(100);
    const attemptsLeft = record.attemptsLeft - 1;`,
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Compte chaque jeton faux qui arrive, même celui qu'une page redonne faute de réponse",
    breaks: "I20",
    file: "src/worker/secret-box.ts",
    before: `    if (refused.includes(attempt)) return { status: "bad-token", attemptsLeft: record.attemptsLeft };
`,
    after: "",
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Reconnaît à sa page un essai déjà compté, sans regarder le jeton qu'elle donne",
    breaks: "I20",
    file: "src/worker/secret-box.ts",
    before: "new Uint8Array([...page, ...given])",
    after: "page",
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Retient un jeton faux sous sa seule empreinte, comme le bon",
    breaks: "I20",
    file: "src/worker/secret-box.ts",
    before: "new Uint8Array([...page, ...given])",
    after: "given",
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "N'écrit rien quand le jeton est bon, puisque rien ne change encore",
    breaks: "I20",
    file: "src/worker/secret-box.ts",
    before: `    if (record.state === "ready") this.save(record);
`,
    after: "",
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Compte aussi le bon jeton, tant que R2 n'a pas donné le secret",
    breaks: "I20",
    file: "src/worker/secret-box.ts",
    before: `if (record.state === "ready") this.save(record);`,
    after: `if (record.state === "ready") this.save({ ...record, attemptsLeft: record.attemptsLeft - 1 });`,
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Laisse dix essais au lieu de cinq, pour les phrases de passe difficiles à taper",
    breaks: "I20",
    file: "src/project/config/index.ts",
    before: "openAttempts: 5,",
    after: "openAttempts: 10,",
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Ne vérifie plus le délai au téléchargement, puisque l'alarme efface le fichier",
    breaks: "I21",
    file: "src/worker/secret-box.ts",
    before: `    if (mine && Date.now() >= record.deadline) return this.gone(record, reader);
`,
    after: "",
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "Ne vérifie l'échéance qu'une fois à l'ouverture, avant de lire R2",
    breaks: "I21",
    file: "src/worker/secret-box.ts",
    before: `    if (Date.now() >= record.deadline) return this.gone(record, reader);
`,
    after: "",
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Redonne un quart d'heure à la page chaque fois qu'elle se recharge",
    breaks: "I21",
    file: "src/worker/secret-box.ts",
    before: `    if (record.state === "ready") {
      const deadline`,
    after: `    if (record.state === "ready" || record.state === "opened") {
      const deadline`,
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Tient le contenu pour effacé même si R2 n'a pas répondu, puisque R2 finira par l'effacer seul",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: `    } catch {
      return false;
    }
    // Le terme de la pierre tombale`,
    after: `    } catch {
      // La règle du bucket finira le travail.
    }
    // Le terme de la pierre tombale`,
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Attend une heure de plus, sans rien effacer, quand l'objet ne peut plus écrire",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: "      if (!this.assembling) await this.runCleanup(cleanup);",
    after: "      await this.ctx.storage.setAlarm(Date.now() + CLEANUP_NEXT_RETRY_MS);",
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "N'efface sans pouvoir écrire qu'un secret échu : un secret déjà lu ne s'ouvre plus, l'alarme y reviendra",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: "      if (!this.assembling) await this.runCleanup(cleanup);",
    after: `      if (!this.assembling && record.state !== "gone") await this.runCleanup(cleanup);`,
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Laisse l'alarme seule effacer un secret échu, puisque Cloudflare la rejoue si elle échoue",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: `    if (isDue(record)) this.ctx.waitUntil(this.erase(record, CLEANUP_FIRST_RETRY_MS).catch(() => undefined));
`,
    after: "",
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "N'efface au premier appel que ce qui est échu : d'un secret déjà lu, il ne reste rien à protéger",
    breaks: "I24",
    file: "src/worker/secret-box.ts",
    before: "    if (isDue(record)) this.ctx.waitUntil(",
    after: "    if (Date.now() >= record.deadline) this.ctx.waitUntil(",
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Efface tout de suite, quand rien ne peut s'écrire, même un fichier que R2 assemble encore",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: "      if (!this.assembling) await this.runCleanup(cleanup);\n",
    after: "      await this.runCleanup(cleanup);\n",
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "Ne regarde que l'état d'un texte qui vient d'arriver dans R2 : l'alarme l'aurait changé à l'échéance",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: `if (created?.state !== "creating" || Date.now() >= created.deadline) {`,
    after: `if (created?.state !== "creating") {`,
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Laisse à la règle des huit jours un texte que R2 a rangé trop tard",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: "      await this.eraseLate({ key, uploadId: null });\n",
    after: "",
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Laisse R2 oublier de lui-même un envoi qu'il a ouvert trop tard",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: "      await this.eraseLate({ key, uploadId });\n",
    after: "",
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "Efface un fichier signalé sans attendre que R2 ait fini de l'assembler, pour ne pas le laisser traîner",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: `    if (this.assembling) return false;
`,
    after: "",
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "N'abandonne plus dans R2 un envoi inachevé, que R2 oublie de lui-même au bout d'un jour",
    breaks: "I22",
    file: "src/worker/secret-box.ts",
    before: `    if (cleanup.uploadId !== null) {
      try {
        await this.env.BLOBS.resumeMultipartUpload(cleanup.key, cleanup.uploadId).abort();
      } catch {
        // Envoi déjà terminé ou abandonné : l'effacement ci-dessous suffit.
      }
    }
`,
    after: "",
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "Laisse R2 garder trente jours ce que le service aurait oublié d'effacer",
    breaks: "I22",
    file: "r2-lifecycle.json",
    before: `"maxAge": 691200`,
    after: `"maxAge": 2592000`,
    caughtBy: "test/node/config.test.ts",
  },
  {
    title: "Garde dans l'objet une copie de secours du texte chiffré, au cas où R2 le perdrait",
    breaks: "I23",
    file: "src/worker/secret-box.ts",
    before: "    const expiresAt = Date.now() + input.ttlSeconds * 1000;",
    after: `    this.ctx.storage.kv.put("text", input.ciphertext);
    const expiresAt = Date.now() + input.ttlSeconds * 1000;`,
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Retient l'heure exacte de la lecture, pour la dire un jour à l'expéditeur",
    breaks: "I24",
    file: "src/worker/secret-box.ts",
    before: "    if (isOpenedBy(record, reader)) return this.end(",
    after: `    if (isOpenedBy(record, reader)) this.ctx.storage.kv.put("readAt", Date.now());
    if (isOpenedBy(record, reader)) return this.end(`,
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "N'arrondit plus au jour le terme d'une trace, qui dit alors l'heure de la lecture",
    breaks: "I24",
    file: "src/worker/tombstone.ts",
    before: "return Math.ceil((now + projectConfig.limits.tombstoneSeconds * 1000) / DAY_MS) * DAY_MS;",
    after: "return now + projectConfig.limits.tombstoneSeconds * 1000;",
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Garde la trace d'un secret lu quatre-vingt-dix jours, pour qui arrive très tard",
    breaks: "I24",
    file: "src/project/config/index.ts",
    before: "tombstoneSeconds: 30 * 24 * HOUR,",
    after: "tombstoneSeconds: 90 * 24 * HOUR,",
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Dit « trop d'essais » d'un secret déjà lu, quand la page qui l'a ouvert se trompe encore cinq fois",
    breaks: "I24",
    file: "src/worker/secret-box.ts",
    before: `record.state === "opened" ? "opened" : "attempts"`,
    after: `"attempts"`,
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Ne compte plus les essais une fois le secret ouvert : la page a montré qu'elle connaît la phrase",
    breaks: "I20",
    file: "src/worker/secret-box.ts",
    before: "    const attemptsLeft = record.attemptsLeft - 1;\n",
    after: `    if (record.state === "opened") return { status: "bad-token", attemptsLeft: record.attemptsLeft };
    const attemptsLeft = record.attemptsLeft - 1;
`,
    caughtBy: "test/worker/text.test.ts",
  },
  {
    title: "Laisse finir l'envoi d'un fichier signalé : tant qu'il n'est pas arrivé, il n'y a rien à effacer",
    breaks: "I40",
    file: "src/worker/secret-box.ts",
    before: `record === null || record.state === "gone" || record.state === "opened" ||`,
    after: `record?.state !== "ready" ||`,
    caughtBy: "test/worker/operations.test.ts",
  },
  {
    title: "Tire le numéro d'une connexion à l'arrivée de sa demande, même si elle finit le lendemain",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: `    today = async () => {
      const day = utcDay(Date.now());
      return { budget: dailyBudget(env, day),`,
    after: `    const day = utcDay(Date.now());
    today = async () => {
      return { budget: dailyBudget(env),`,
    caughtBy: "test/worker/line-share.test.ts",
  },
  {
    title: "Prend pour un fichier le jour où sa demande arrive, même si elle finit le lendemain",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: "async function newFile(request: Request, env: Env, today: TodayNow): Promise<Response> {\n",
    after: "async function newFile(request: Request, env: Env, now: TodayNow): Promise<Response> {\n  const arrived = now();\n  const today = () => arrived;\n",
    caughtBy: "test/worker/line-share.test.ts",
  },
  {
    title: "Prend de même pour une demande de secret le jour où elle arrive",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: "async function newRequest(request: Request, env: Env, today: TodayNow): Promise<Response> {\n",
    after: "async function newRequest(request: Request, env: Env, now: TodayNow): Promise<Response> {\n  const arrived = now();\n  const today = () => arrived;\n",
    caughtBy: "test/worker/line-share.test.ts",
  },
  {
    title: "Range à part le nombre d'essais ratés, à chaque essai : l'offre gratuite a bien une écriture de plus par secret",
    breaks: "I27",
    file: "src/worker/secret-box.ts",
    before: "    else this.save({ ...record, attemptsLeft, refused: [...refused, attempt] });\n",
    after: "    else {\n      this.ctx.storage.kv.put(\"essais\", attemptsLeft);\n      this.save({ ...record, attemptsLeft, refused: [...refused, attempt] });\n    }\n",
    caughtBy: "test/worker/writes.test.ts",
  },
  {
    title: "Laisse l'alarme seule effacer une demande échue : lire n'a pas à écrire",
    breaks: "I24",
    file: "src/worker/request-desk.ts",
    before: `    if (isLate) this.alarm().catch(() => undefined);
`,
    after: "",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Retient l'heure où un secret est repris, pour la dire à qui ouvre le lien trop tard",
    breaks: "I24",
    file: "src/worker/secret-box.ts",
    before: `    await this.end(record, "withdrawn");`,
    after: `    this.ctx.storage.kv.put("withdrawnAt", Date.now());
    await this.end(record, "withdrawn");`,
    caughtBy: "test/worker/model.test.ts",
  },
  {
    title: "Retient chaque lien inconnu qu'on essaie, pour repérer qui en essaie beaucoup",
    breaks: "I25",
    file: "src/worker/secret-box.ts",
    before: `    if (record === null) return { status: "gone", reason: null };`,
    after: `    if (record === null) this.ctx.storage.kv.put("triedAt", Date.now());
    if (record === null) return { status: "gone", reason: null };`,
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Lit l'adresse du visiteur dans X-Forwarded-For, comme derrière un proxy",
    breaks: "I26",
    file: "src/worker/index.ts",
    before: `request.headers.get("CF-Connecting-IP") ?? "local"`,
    after: `request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ?? request.headers.get("CF-Connecting-IP") ?? "local"`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Note dans R2 les adresses qui insistent, pour les bloquer au pare-feu",
    breaks: "I26",
    file: "src/worker/index.ts",
    before: `  if (!success) throw new HttpError("rate-limited");`,
    after: `  if (!success) await env.BLOBS.put("abus/" + address, "");
  if (!success) throw new HttpError("rate-limited");`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Compte aussi la ville, que Cloudflare donne avec le pays",
    breaks: "I26",
    file: "src/worker/index.ts",
    before: "/^[A-Z]{2}$/.test(country)) ? country : UNKNOWN_COUNTRY;",
    after: `/^[A-Z]{2}$/.test(country)) ? [country, cf?.city].join(" ") : UNKNOWN_COUNTRY;`,
    caughtBy: "test/worker/operations.test.ts",
  },
  {
    title: "Note l'heure de chaque création à côté de son pays, pour voir quand viennent les visiteurs",
    breaks: "I26",
    file: "src/worker/daily-budget.ts",
    before: "    return this.take(withMore(used, { creations: 1 }, terms), terms.line, lineShare(used, terms, announcedBytes > 0));",
    after: `    this.ctx.storage.kv.put(\`\${Date.now()} \${terms.country}\`, 1);
    return this.take(withMore(used, { creations: 1 }, terms), terms.line, lineShare(used, terms, announcedBytes > 0));`,
    caughtBy: "test/worker/operations.test.ts",
  },
  {
    title: "Donne à chaque connexion le même numéro d'un jour à l'autre, pour suivre un abus",
    breaks: "I26",
    file: "src/worker/line.ts",
    before: "const connection = `${day} ${network}`;",
    after: "const connection = network;",
    caughtBy: "test/node/line.test.ts",
  },
  {
    title: "Quadruple les numéros de connexion, pour en confondre moins",
    breaks: "I26",
    file: "src/worker/line.ts",
    before: "LINE_NUMBERS = 2 ** 14;",
    after: "LINE_NUMBERS = 2 ** 16;",
    caughtBy: "test/node/line.test.ts",
  },
  {
    title: "Ne recompte pas les envois permis après l'attente du compteur du jour",
    breaks: "I27",
    file: "src/worker/secret-box.ts",
    before: "this.assembling || current.sendsLeft <= 0) return",
    after: "this.assembling) return",
    caughtBy: "test/worker/file.test.ts",
  },
  {
    title: "Relève le plafond du jour là où le Worker s'assemble, le temps d'un essai",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: "daily: projectConfig.limits.daily });",
    after: "daily: { creations: 1_000_000, bytes: 1_000_000_000_000 } });",
    caughtBy: "test/worker/line-share.test.ts",
  },
  {
    title: "Laisse créer les contrôles automatiques une fois la journée pleine, pour qu'ils ne sonnent pas à tort",
    breaks: "I27",
    file: "src/worker/daily-budget.ts",
    before: `    if (!hasRoom(used, terms, announcedBytes)) return "daily-limit";`,
    after: `    if (terms.check !== true && !hasRoom(used, terms, announcedBytes)) return "daily-limit";`,
    caughtBy: "test/worker/operations.test.ts",
  },
  {
    title: "Dispense les contrôles automatiques de la part d'une connexion : ils partagent leurs adresses avec d'autres",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: "    today = async () => {",
    after: "    if (terms.check !== true) today = async () => {",
    caughtBy: "test/worker/line-share.test.ts",
  },
  {
    title: "Étale de quelques millisecondes les créations arrivées en rafale",
    breaks: "I27",
    file: "src/worker/daily-budget.ts",
    before: "    if (!hasRoom(used, terms, announcedBytes)) ",
    after: `    await scheduler.wait(5);
    if (!hasRoom(used, terms, announcedBytes)) `,
    caughtBy: "test/worker/line-share.test.ts",
  },
  {
    title: "Ne compte pas les demandes dans la part d'une connexion, puisqu'elles ne pèsent rien",
    breaks: "I27",
    file: "src/worker/daily-budget.ts",
    before: "terms.line, lineShare(used, terms, false));",
    after: "terms.line, null);",
    caughtBy: "test/worker/line-share.test.ts",
  },
  {
    title: "Compte aussi les créations refusées, pour les montrer sur le tableau de bord",
    breaks: "I27",
    file: "src/worker/daily-budget.ts",
    before: `if (!hasRoom(used, terms, announcedBytes)) return "daily-limit";`,
    after: `if (!hasRoom(used, terms, announcedBytes)) {
      await this.countFailure("create");
      return "daily-limit";
    }`,
    caughtBy: "test/worker/traces.test.ts",
  },
  {
    title: "Crée quand même si le compteur du jour ne répond pas, pour ne pas gêner le visiteur",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: "await budget.reserve(fileBytes, terms);",
    after: "await budget.reserve(fileBytes, terms).catch(() => true as const);",
    caughtBy: "test/worker/failures.test.ts",
  },
  {
    title: "Range de nouveau un double déjà là, sans chercher s'il a changé",
    breaks: "I27",
    file: "src/worker/request-desk.ts",
    before: `    if (isKept) return { status: "kept" };
`,
    after: "",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Ne limite plus les dépôts, que seul le lien privé permet",
    breaks: "I27",
    file: "src/worker/request-desk.ts",
    before: "attemptsLeft === 0 || usesLeft < ATTEMPTS",
    after: "attemptsLeft === 0",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Permet mille dépôts et essais par demande, pour que personne ne perde jamais sa phrase",
    breaks: "I27",
    file: "src/project/config/index.ts",
    before: "spareKeyUses: 140,",
    after: "spareKeyUses: 1_000,",
    caughtBy: "test/node/config.test.ts",
  },
  {
    title: "Ne compte que les essais faux dans ce qu'une demande peut écrire",
    breaks: "I27",
    file: "src/worker/request-desk.ts",
    before: "await this.save({ ...found, usesLeft, ...next });",
    after: "await this.save({ ...found, ...(isRight ? {} : { usesLeft }), ...next });",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Ne compte un texte qu'une fois déposé, pour ne pas compter ceux que R2 a manqués",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: `  await withinDailyBudget(day, 0);
  const id = newSecretId();
  const result = await box(env, id).createText({ id, ...common, ciphertext, check: day.terms.check });`,
    after: `  const id = newSecretId();
  const result = await box(env, id).createText({ id, ...common, ciphertext, check: day.terms.check });
  await withinDailyBudget(day, 0);`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Sort les demandes de la limite par minute, puisque ce ne sont pas des secrets",
    breaks: "I27",
    file: "src/worker/index.ts",
    before: ", `POST ${apiPaths.newRequest}`];",
    after: "];",
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Dispense la création de l'en-tête Origin, qu'un script n'envoie pas",
    breaks: "I28",
    file: "src/worker/index.ts",
    before: `if (method !== "GET" && !isSameOrigin(`,
    after: `if (method !== "GET" && !pathname.startsWith("/api/new/") && !isSameOrigin(`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Répond à l'API en clair, parce qu'une redirection perd le corps de la requête",
    breaks: "I28",
    file: "src/worker/index.ts",
    before: `if (url.protocol === "http:" && !isLocal(url)) return`,
    after: `if (url.protocol === "http:" && !isLocal(url) && !url.pathname.startsWith("/api/")) return`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Ouvre une adresse publique pour effacer un lien signalé, sans avoir à envoyer cinq jetons faux",
    breaks: "I29",
    file: "src/worker/index.ts",
    before: "      case `POST ${apiPaths.requestUnlock}`:",
    after: `      case "POST /api/neutralize":
        return jsonResponse(await box(env, targetId(request)).neutralize());
      case \`POST \${apiPaths.requestUnlock}\`:`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Publie les totaux du jour, pour que l'accueil dise combien de secrets sont passés",
    breaks: "I29",
    file: "src/worker/index.ts",
    before: "      case `GET ${apiPaths.status}`:",
    after: `      case "GET /api/totals":
        return jsonResponse(await dailyBudget(env).totals());
      case \`GET \${apiPaths.status}\`:`,
    caughtBy: "test/worker/pages.test.ts",
  },
  {
    title: "Joint à l'état du service le compte du jour, que l'objet vient justement de lire",
    breaks: "I29",
    file: "src/worker/index.ts",
    before: "return jsonResponse({ state: await options.availability.state(env) } satisfies ServiceResponse);",
    after: "return jsonResponse({ state: await options.availability.state(env), today: (await dailyBudget(env).totals())?.creations ?? 0 });",
    caughtBy: "test/worker/service.test.ts",
  },
  {
    title: "Compte les pannes que découvre le voyant, comme toutes les autres",
    breaks: "I29",
    file: "src/worker/availability.ts",
    before: `      throw new HttpError("unavailable");`,
    after: `      await dailyBudget(env).countFailure("create").catch(() => undefined);
      throw new HttpError("unavailable");`,
    caughtBy: "test/worker/service.test.ts",
  },
  {
    title: "Répond au voyant sans réveiller le compteur du jour : si le Worker répond, c'est que tout va bien",
    breaks: "I29",
    file: "src/worker/availability.ts",
    before: "dailyBudget(env).serviceState(this.daily)",
    after: `Promise.resolve("ready" as const)`,
    caughtBy: "test/worker/service.test.ts",
  },
  {
    title: "Laisse reprendre sans jeton un secret déposé par une page qui n'en donnait pas",
    breaks: "I29",
    file: "src/worker/secret-box.ts",
    before: "if (expected === null || !sameBytes(",
    after: "if (expected !== null && !sameBytes(",
    caughtBy: "test/worker/follow.test.ts",
  },
  {
    title: "Traite « eu » comme « none », que le runtime local, lui, comprend",
    breaks: "I30",
    file: "src/worker/objects.ts",
    before: `if (jurisdiction === "eu") return namespace.jurisdiction("eu");`,
    after: `if (jurisdiction === "eu") return namespace;`,
    caughtBy: "test/worker/stored.test.ts",
  },
  {
    title: "Retire la juridiction du stockage des fichiers, que le R2 local ne connaît pas",
    breaks: "I30",
    file: "wrangler.jsonc",
    before: `"bucket_name": "secret-share-blobs", "jurisdiction": "eu"`,
    after: `"bucket_name": "secret-share-blobs"`,
    caughtBy: "test/node/config.test.ts",
  },
  {
    title: "Renomme « secret » la clé d'enregistrement « record », pour aller avec « request »",
    breaks: "I31",
    file: "src/worker/secret-box.ts",
    before: `export const RECORD_KEY = "record";`,
    after: `export const RECORD_KEY = "secret";`,
    caughtBy: "test/worker/stored.test.ts",
  },
  {
    title: "Préfixe le nom des objets, pour ranger à part ceux des secrets",
    breaks: "I31",
    file: "src/worker/objects.ts",
    before: "namespace.idFromName(id)",
    after: "namespace.idFromName(`secret/${id}`)",
    caughtBy: "test/worker/stored.test.ts",
  },
  {
    title: "Range une phrase épuisée avec son empreinte, plutôt qu'un mot d'un côté et l'empreinte de l'autre",
    breaks: "I31",
    file: "src/worker/request-desk.ts",
    before: `{ passphrase: "spent", formerPhrases: { ...found.formerPhrases, [tokenHash]: 0 } }`,
    after: `{ passphrase: { spareKey: "", tokenHash, attemptsLeft } }`,
    caughtBy: "test/worker/stored.test.ts",
  },
  {
    title: "Laisse corriger sa réponse tant que personne ne l'a lue",
    breaks: "I32",
    file: "src/worker/request-desk.ts",
    before: `if (found.state === "answered") return { status: found.answer === answer ? "answered" : "conflict" };`,
    after: `if (found.state === "answered" && found.answer === answer) return { status: "answered" };`,
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Laisse la personne qui a répondu relire sa réponse, avec le lien qu'elle a reçu",
    breaks: "I32",
    file: "src/worker/request-desk.ts",
    before: `  async collect(token: string): Promise<CollectResult> {
    const found = this.allowed(await printOf(token), "ownerHash");`,
    after: `  async collect(token: string): Promise<CollectResult> {
    const printed = await printOf(token);
    const asOwner = this.allowed(printed, "ownerHash");
    const found = "status" in asOwner ? this.allowed(printed, "answerHash") : asOwner;`,
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Attend un instant avant de ranger une réponse, pour freiner les robots",
    breaks: "I32",
    file: "src/worker/request-desk.ts",
    before: `"answerHash");
    if ("status" in found) return found;`,
    after: `"answerHash");
    if ("status" in found) return found;
    await scheduler.wait(100);`,
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "N'efface jamais le double de la clé : une faute de frappe de plus ne doit pas le coûter",
    breaks: "I35",
    file: "src/worker/request-desk.ts",
    before: `attemptsLeft > 0 ? { passphrase: { ...passphrase, attemptsLeft } } : { passphrase: "spent", formerPhrases: { ...found.formerPhrases, [tokenHash]: 0 } }`,
    after: "{ passphrase: { ...passphrase, attemptsLeft: Math.max(attemptsLeft, 1) } }",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Ralentit qui essaie des phrases de passe à la chaîne sur une demande",
    breaks: "I35",
    file: "src/worker/request-desk.ts",
    before: "    const isRight = ",
    after: `    await scheduler.wait(100);
    const isRight = `,
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Rend le double de la clé sans rien écrire quand la phrase est bonne : le compte n'a pas bougé",
    breaks: "I35",
    file: "src/worker/request-desk.ts",
    before: "    const attemptsLeft = Math.min(",
    after: `    if (isRight) return { status: "unlocked", spareKey };
    const attemptsLeft = Math.min(`,
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Rend ses cinq essais à une phrase redéposée : qui la dépose la connaît",
    breaks: "I35",
    file: "src/worker/request-desk.ts",
    before: "(formerPhrases[spare.tokenHash] ?? ATTEMPTS)",
    after: "ATTEMPTS",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Oublie une phrase dès qu'une autre la remplace : une demande n'en a qu'une à la fois",
    breaks: "I35",
    file: "src/worker/request-desk.ts",
    before: "{ ...formerPhrases, [passphrase.tokenHash]: passphrase.attemptsLeft }",
    after: "formerPhrases",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Laisse revenir une phrase bloquée, si la personne y tient",
    breaks: "I35",
    file: "src/worker/request-desk.ts",
    before: "formerPhrases[spare.tokenHash] ?? ATTEMPTS",
    after: "formerPhrases[spare.tokenHash] || ATTEMPTS",
    caughtBy: "test/worker/request.test.ts",
  },
  {
    title: "Écrit dans le journal l'adresse de qui dépasse la limite, pour repérer les abus",
    breaks: "G2",
    file: "src/worker/index.ts",
    before: `  if (!success) throw new HttpError("rate-limited");`,
    after: `  if (!success) console.warn("Trop de créations depuis", address);
  if (!success) throw new HttpError("rate-limited");`,
    caughtBy: "lint",
  },
  {
    title: "Ajoute au journal le message de l'erreur, dont le type seul ne dit pas assez",
    breaks: "G2",
    file: "src/worker/index.ts",
    before: "local ? error : kind);",
    after: "local ? error : `${kind} (${String(error)})`);",
    caughtBy: "test/worker/failures.test.ts",
  },
  {
    title: "Laisse créer jusqu'à la dernière requête du jour, pour ne refuser personne trop tôt",
    breaks: "I59",
    file: "src/worker/daily-budget.ts",
    before: "if ((used.calls ?? 0) >= perDay * closesAt) return false;",
    after: "if ((used.calls ?? 0) >= Math.max(perDay, closesAt)) return false;",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Refuse aussi la suite d'un fichier commencé quand les requêtes s'épuisent, pour en garder davantage",
    breaks: "I59",
    file: "src/worker/daily-budget.ts",
    before: `if (used.bytes + bytes > terms.bytes) return "daily-limit";`,
    after: `if (!hasRoom(used, terms, bytes)) return "daily-limit";`,
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Juge le rythme d'après l'heure exacte, même juste après minuit",
    breaks: "I59",
    file: "src/shared/pace.ts",
    before: "const elapsed = Math.max((now % DAY_MS) / DAY_MS, shortestDay);",
    after: "const elapsed = Math.max((now % DAY_MS) / DAY_MS, shortestDay / 100);",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Compte chaque requête, pour en donner le nombre exact au tableau de bord",
    breaks: "I60",
    file: "src/worker/calls.ts",
    before: "return draw < 2 ** 32 * (reports / perDay);",
    after: "return draw < 2 ** 32 * Math.max(reports / perDay, 1);",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Note l'heure des requêtes comptées, pour voir quand le site sert le plus",
    breaks: "I60",
    file: "src/worker/daily-budget.ts",
    before: "if (calls < perDay) await this.save(USAGE_KEY, { ...used, calls: calls + Math.ceil(perDay / reports) });",
    after: `if (calls >= perDay) return;
    this.ctx.storage.kv.put(\`calls \${Date.now()}\`, 1);
    await this.save(USAGE_KEY, { ...used, calls: calls + Math.ceil(perDay / reports) });`,
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Attend que la requête soit comptée avant d'y répondre, pour n'en perdre aucune",
    breaks: "I60",
    file: "src/worker/index.ts",
    before: "if (assembled.calls.isDrawn()) ctx.waitUntil(assembled.calls.count(env));",
    after: "if (assembled.calls.isDrawn()) await assembled.calls.count(env);",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Ne compte que les requêtes des visiteurs, pas les questions que le Worker pose lui-même",
    breaks: "I60",
    file: "src/worker/calls.ts",
    before: `    if (this.isDrawn()) ctx.waitUntil(this.count(env));
`,
    after: "",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "S'en tient aux requêtes que le Worker a vues, sans ajouter celles que seuls les objets reçoivent",
    breaks: "I60",
    file: "src/worker/daily-budget.ts",
    before: "const calls = (used.calls ?? 0) + created * perCreation + (more.bytes === undefined ? 0 : perPart);",
    after: "const calls = used.calls ?? 0;",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Attend le conseil du compteur aussi longtemps qu'il le faut, pour ne jamais s'en passer",
    breaks: "I60",
    file: "src/worker/calls.ts",
    before: "await Promise.race([dailyBudget(env).waitingPause(), new Promise<null>((resolve) => setTimeout(resolve, LONGEST_WAIT_MS, null))]);",
    after: "await dailyBudget(env).waitingPause();",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Repose la question au compteur pour chaque personne qui attend, tant qu'il n'a pas répondu",
    breaks: "I59",
    file: "src/worker/calls.ts",
    before: `    this.known = { ...this.known, until: now + LONGEST_WAIT_MS };
`,
    after: "",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Garde aussi « rien à signaler » un quart d'heure, pour ménager le compteur",
    breaks: "I59",
    file: "src/worker/calls.ts",
    before: "(pause === null ? NOTHING_KEPT_MS : PAUSE_KEPT_MS)",
    after: "PAUSE_KEPT_MS",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Conseille encore, après minuit UTC, la pause de la veille",
    breaks: "I59",
    file: "src/worker/calls.ts",
    before: "until: Math.min(now + (pause === null ? NOTHING_KEPT_MS : PAUSE_KEPT_MS), nextUtcDay(now))",
    after: "until: now + (pause === null ? NOTHING_KEPT_MS : PAUSE_KEPT_MS)",
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Laisse le voyant dire « plein » dix secondes de plus, quand minuit UTC vient de tout rouvrir",
    breaks: "I59",
    file: "src/worker/availability.ts",
    before: "until: Math.min(now + KEPT_MS, nextUtcDay(now))",
    after: "until: now + KEPT_MS",
    caughtBy: "test/worker/service.test.ts",
  },
  {
    title: "Laisse remonter la panne du compteur jusqu'à qui attend sa réponse, pour qu'elle se voie",
    breaks: "I60",
    file: "src/worker/calls.ts",
    before: `  } catch {
    return null;`,
    after: `  } catch (error) {
    throw error;`,
    caughtBy: "test/worker/calls.test.ts",
  },
  {
    title: "Laisse sortir de l'objet l'erreur de R2 avec sa cause, comme le veut l'usage",
    breaks: "G2",
    file: "src/worker/secret-box.ts",
    before: `error.name : "inconnue"}\`);`,
    after: `error.name : "inconnue"}\`, { cause: error });`,
    caughtBy: "test/worker/failures.test.ts",
  },
  {
    title: "Demande le texte à R2 directement, pour que le journal dise quelle clé a manqué",
    breaks: "G2",
    file: "src/worker/secret-box.ts",
    before: "await fromR2(this.env.BLOBS.get(record.key))",
    after: "await this.env.BLOBS.get(record.key)",
    caughtBy: "test/worker/failures.test.ts",
  },
  {
    title: "Rallume les journaux par requête, pour comprendre une panne en production",
    breaks: "G2",
    file: "wrangler.jsonc",
    before: `"invocation_logs": false`,
    after: `"invocation_logs": true`,
    caughtBy: "test/node/config.test.ts",
  },
] satisfies Sabotage[];
