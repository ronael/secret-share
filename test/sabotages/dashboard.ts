import type { Sabotage } from "./sabotage";

/** Le tableau de bord privé, et les deux scripts qui l'accompagnent. */
export default [
  // Sans session, rien.
  {
    title: "Croire l'en-tête de Cloudflare Access, plutôt que de redemander la passkey",
    breaks: "I36",
    file: "src/dashboard/worker/entrance.ts",
    before: "  return token !== null && doorkeeper(env).isOpen(token);",
    after: `  // Derrière Cloudflare Access, la personne est déjà reconnue.
  if (request.headers.has("Cf-Access-Jwt-Assertion")) return true;
  return token !== null && doorkeeper(env).isOpen(token);`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Ne demander la session qu'à l'arrivée d'une demande, dont le corps peut attendre qu'elle soit fermée",
    breaks: "I36",
    file: "src/dashboard/worker/index.ts",
    before: `  if (!isSecretId(body?.id)) throw new HttpError("invalid-request");
  // Le corps a pu traîner, et la session se fermer entre-temps, depuis un autre appareil : on le redemande juste avant d'effacer.
  if (!(await isAdmitted(request, url, env))) throw new HttpError("unauthorized");
`,
    after: `  if (!isSecretId(body?.id)) throw new HttpError("invalid-request");
`,
    caughtBy: "test/worker/dashboard.test.ts",
  },
  {
    title: "Prendre pour la dernière mise en ligne l'étiquette qui porte la date la plus lointaine",
    breaks: "I51",
    file: "src/dashboard/client/features/health/adapters/github.ts",
    before: "    .filter(({ at }) => at <= now)\n",
    after: "",
    caughtBy: "test/node/dashboard/health.test.ts",
  },
  {
    title: "Croire l'heure de fin qu'écrit le réglage d'un lien, aussi lointaine soit-elle",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "now > setup.expiresAt || setup.expiresAt > latest || this.isUsed(setup)",
    after: "now > setup.expiresAt || this.isUsed(setup)",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Montrer les totaux sans session, puisqu'ils ne disent rien d'un secret",
    breaks: "I36",
    file: "src/dashboard/worker/index.ts",
    before: `async function api(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  if (!(await isAdmitted(request, url, env)))`,
    after: `async function api(request: Request, url: URL, env: WorkerEnv): Promise<Response> {
  if (url.pathname !== dashboardPaths.totals && !(await isAdmitted(request, url, env)))`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Publier les totaux du jour sur le site, puisque ce ne sont que des nombres",
    breaks: "I36",
    file: "src/worker/index.ts",
    before: "      case `GET ${apiPaths.status}`:",
    after: `      case "GET /api/totals":
        return jsonResponse(await dailyBudget(env).totals());
      case \`GET \${apiPaths.status}\`:`,
    caughtBy: "test/worker/dashboard.test.ts",
  },
  {
    title: "Autoriser la page du site à lire les totaux du tableau, pour y montrer l'activité du jour",
    breaks: "I36",
    file: "src/dashboard/worker/index.ts",
    before: "      return jsonResponse({ days: await env.SERVICE.dailyTotals(count, before) } satisfies TotalsResponse);",
    after: `      const totals = jsonResponse({ days: await env.SERVICE.dailyTotals(count, before) } satisfies TotalsResponse);
      return withHeaders(totals, { "Access-Control-Allow-Origin": \`https://\${projectConfig.domain}\`, "Access-Control-Allow-Credentials": "true" });`,
    caughtBy: "test/worker/dashboard.test.ts",
  },
  // Une signature qui n'ouvre que si tout y est.
  {
    title: "Comparer l'origine par son début, pour accepter aussi un autre port",
    breaks: "I37",
    file: "src/dashboard/worker/passkey.ts",
    before: "client.origin !== place.origin",
    after: "!String(client.origin).startsWith(place.origin)",
    caughtBy: "test/worker/passkey.test.ts",
  },
  {
    title: "Se passer de l'empreinte du domaine, puisque l'origine le dit déjà",
    breaks: "I37",
    file: "src/dashboard/worker/passkey.ts",
    before: "  return sameBytes(authenticatorData.slice(0, FLAGS_AT), await sha256(place.rpId)) ? client.challenge : null;",
    after: "  return client.challenge;",
    caughtBy: "test/worker/passkey.test.ts",
  },
  {
    title: "Prendre une création pour une entrée, puisque le défi et l'origine sont les mêmes",
    breaks: "I37",
    file: "src/dashboard/worker/passkey.ts",
    before: "client?.type !== type",
    after: "client === null",
    caughtBy: "test/worker/passkey.test.ts",
  },
  {
    title: "Ne refuser un cadre que s'il nomme son site, car un gestionnaire en annonce un à tort",
    breaks: "I37",
    file: "src/dashboard/worker/passkey.ts",
    before: "(client.crossOrigin ?? false) !== false || client.topOrigin !== undefined",
    after: "client.topOrigin !== undefined",
    caughtBy: "test/worker/passkey.test.ts",
  },
  {
    title: "Se passer de la signature des anciens PC sous Windows, que WebCrypto refuse parfois",
    breaks: "I37",
    file: "src/dashboard/worker/passkey.ts",
    before: "(await isSignedBy(passkey, signed)) ? challenge : null",
    after: "(passkey.algorithm === -257 || (await isSignedBy(passkey, signed))) ? challenge : null",
    caughtBy: "test/worker/passkey.test.ts",
  },
  {
    title: "Reconnaître un défi à sa longueur, puisque la passkey l'a signé",
    breaks: "I37",
    file: "src/dashboard/worker/challenge.ts",
    before: "if (!genuine) return null;",
    after: "if (!genuine && bytes.byteLength !== CHALLENGE_BYTES) return null;",
    caughtBy: "test/worker/challenge.test.ts",
  },
  {
    title: "Laisser une heure pour signer un défi, le temps de retrouver son téléphone",
    breaks: "I37",
    file: "src/dashboard/worker/challenge.ts",
    before: "const CHALLENGE_MS = 5 * 60 * 1000;",
    after: "const CHALLENGE_MS = 60 * 60 * 1000;",
    caughtBy: "test/worker/challenge.test.ts",
  },
  {
    title: "N'écarter que le tout dernier défi, pour que deux appareils entrent en même temps",
    breaks: "I37",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "date <= (kv.get<number>(LAST_CHALLENGE) ?? 0)",
    after: "date === kv.get<number>(LAST_CHALLENGE)",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Ne tirer une session qu'une fois le défi vérifié, pour un calcul de moins",
    breaks: "I37",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: `    const session = await this.newSession();
    const { kv } = this.ctx.storage;
    // Rien d'asynchrone d'ici à l'écriture : deux demandes ne se servent pas du même défi, et une
    // passkey remplacée entre-temps n'ouvre plus rien.
    if (date === null || date <= (kv.get<number>(LAST_CHALLENGE) ?? 0) || this.passkey()?.id !== passkey.id) return { status: "refused" };`,
    after: `    const { kv } = this.ctx.storage;
    if (date === null || date <= (kv.get<number>(LAST_CHALLENGE) ?? 0) || this.passkey()?.id !== passkey.id) return { status: "refused" };
    const session = await this.newSession();`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Ne pas relire la passkey avant d'ouvrir, puisqu'on vient de s'en servir",
    breaks: "I37",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: " || this.passkey()?.id !== passkey.id",
    after: "",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Ne plus demander de reconnaître la personne à l'entrée, que son gestionnaire a déjà reconnue",
    breaks: "I37",
    file: "src/dashboard/client/features/entrance/adapters/browser-passkeys.ts",
    before: 'rpId, userVerification: "preferred" };',
    after: 'rpId, userVerification: "discouraged" };',
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
  // Un lien de création : une passkey, dans l'heure, et les sessions se ferment.
  {
    title: "Ne tirer une session qu'une fois sûr que le lien n'a pas servi",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: `    const session = await this.newSession();
    // Rien d'asynchrone d'ici à l'écriture : un lien ne crée qu'une passkey, même ouvert deux fois.
    if (this.isUsed(setup)) return { status: "link-over" };`,
    after: `    if (this.isUsed(setup)) return { status: "link-over" };
    const session = await this.newSession();`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Laisser le lien resservir, au cas où le gestionnaire aurait raté l'enregistrement",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "    kv.put(USED_CODE, setup.codeHash);\n",
    after: "",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Ne garder du dernier lien que son empreinte, qui suffit à le reconnaître",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "    kv.put(USED_EXPIRES_AT, setup.expiresAt);\n",
    after: "",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Croire qu'aucun lien n'a servi quand le tableau n'a pas gardé d'échéance",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "    return kv.get(USED_CODE) === codeHash || expiresAt < (kv.get<number>(USED_EXPIRES_AT) ?? 0);",
    after: `    const usedExpiresAt = kv.get<number>(USED_EXPIRES_AT);
    return usedExpiresAt !== undefined && (kv.get(USED_CODE) === codeHash || expiresAt < usedExpiresAt);`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Ne revérifier avant d'écrire que l'empreinte du lien, puisque son échéance vient d'être comparée",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "if (this.isUsed(setup)) return",
    after: "if (this.ctx.storage.kv.get(USED_CODE) === setup.codeHash) return",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Laisser au workflow le soin de juger si le lien a expiré",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "setup === null || now > setup.expiresAt ||",
    after: "setup === null ||",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Garder les sessions ouvertes quand on change de passkey, pour ne pas déconnecter ses autres appareils",
    breaks: "I38",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "kv.put(SESSIONS, [session.kept]);",
    after: "kv.put(SESSIONS, [...this.sessions(), session.kept]);",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Laisser une journée pour ouvrir le lien de création",
    breaks: "I38",
    file: "src/project/config/index.ts",
    before: "setupLinkSeconds: 3_600,",
    after: "setupLinkSeconds: 86_400,",
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
  {
    title: "Accepter un lien préparé pour toute la semaine, le temps que quelqu'un l'approuve",
    breaks: "I38",
    file: "scripts/passkey.mjs",
    before: "setup.expiresAt > now + dashboardConfig.setupLinkSeconds * 1000 + CLOCK_SKEW_MS",
    after: "setup.expiresAt > now + 7 * 24 * 3_600_000",
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
  {
    title: "Donner aussi le code à GitHub, pour que son résumé montre le lien sur un téléphone",
    breaks: "I38",
    file: "scripts/passkey.mjs",
    before: "dispatch(deployConfig.passkeyWorkflow, { setting })",
    after: "dispatch(deployConfig.passkeyWorkflow, { setting, code })",
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
  {
    title: "Mettre le code du lien avant le « # », que des messageries coupent",
    breaks: "I38",
    file: "src/dashboard/setup-link.ts",
    before: '"#passkey."',
    after: '"?passkey="',
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
  {
    title: "Joindre le code du lien à l'adresse du défi, pour le suivre en cas de panne",
    breaks: "I38",
    file: "src/dashboard/client/features/entrance/adapters/http-gatekeeper.ts",
    before: "askWorker<ChallengeResponse>(dashboardPaths.challenge, request)",
    after: 'askWorker<ChallengeResponse>(`${dashboardPaths.challenge}?code=${code ?? ""}`, request)',
    caughtBy: "test/node/dashboard/entrance.test.ts",
  },
  // La session : sept jours, et elle finit vraiment.
  {
    title: "Allonger la session à un an, pour ne plus montrer sa passkey chaque semaine",
    breaks: "I39",
    file: "src/project/config/index.ts",
    before: "sessionSeconds: 604_800,",
    after: "sessionSeconds: 31_536_000,",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Prolonger la session de qui s'en sert",
    breaks: "I39",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "    return this.sessions().some((session) => sameBytes(session.hash, hash));",
    after: `    const sessions = this.sessions();
    const used = sessions.find((session) => sameBytes(session.hash, hash));
    if (used === undefined) return false;
    const endsAt = Date.now() + dashboardConfig.sessionSeconds * 1000;
    this.ctx.storage.kv.put(SESSIONS, sessions.map((session) => (session === used ? { ...used, endsAt } : session)));
    return true;`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Retenir en mémoire les sessions déjà reconnues, pour un appel au portier de moins",
    breaks: "I39",
    file: "src/dashboard/worker/entrance.ts",
    before: `/** Cette demande vient-elle d'un navigateur qui a montré la passkey ? */
export async function isAdmitted(request: Request, url: URL, env: EntranceEnv): Promise<boolean> {
  const token = sessionToken(request, url);
  return token !== null && doorkeeper(env).isOpen(token);`,
    after: `const admitted = new Set<string>();

/** Cette demande vient-elle d'un navigateur qui a montré la passkey ? */
export async function isAdmitted(request: Request, url: URL, env: EntranceEnv): Promise<boolean> {
  const token = sessionToken(request, url);
  if (token === null) return false;
  if (admitted.has(token)) return true;
  const open = await doorkeeper(env).isOpen(token);
  if (open) admitted.add(token);
  return open;`,
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Taire l'échec d'une déconnexion, pour qu'elle réussisse toujours",
    breaks: "I39",
    file: "src/dashboard/worker/entrance.ts",
    before: "await doorkeeper(env).leave(token);",
    after: "await doorkeeper(env).leave(token).catch(() => undefined);",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Garder aussi le jeton de chaque session, pour savoir laquelle fermer",
    breaks: "I39",
    file: "src/dashboard/worker/doorkeeper.ts",
    before: "kv.put(SESSIONS, [...this.sessions(), session.kept]);",
    after: "kv.put(SESSIONS, [...this.sessions(), { ...session.kept, token: session.token }]);",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Laisser la page lire son cookie, pour qu'elle sache si elle est connectée",
    breaks: "I39",
    file: "src/dashboard/worker/entrance.ts",
    before: "HttpOnly; ",
    after: "",
    caughtBy: "test/worker/entrance.test.ts",
  },
  {
    title: "Donner au cookie le même nom en ligne et en local",
    breaks: "I39",
    file: "src/dashboard/worker/entrance.ts",
    before: 'url.protocol === "https:" ? "__Host-dashboard" : "dashboard"',
    after: '"dashboard"',
    caughtBy: "test/worker/entrance.test.ts",
  },
  // Deux opérations, et aucun contenu.
  {
    title: "Donner au tableau le contenu chiffré d'un secret signalé, pour l'examiner avant de l'effacer",
    breaks: "I40",
    file: "src/worker/operations.ts",
    before: "  /** Efface un secret signalé, sans l'ouvrir, ou une demande : voir `SecretBox.neutralize`. */",
    after: `  /** Le contenu d'un secret signalé, qui reste scellé. */
  async content(id: string): Promise<ArrayBuffer | null> {
    const kept = await this.env.BLOBS.get(projectConfig.storage.textPrefix + id);
    return kept === null ? null : kept.arrayBuffer();
  }

  /** Efface un secret signalé, sans l'ouvrir, ou une demande : voir \`SecretBox.neutralize\`. */`,
    caughtBy: "test/worker/operations.test.ts",
  },
  {
    title: "Joindre aux totaux la liste de ce qui attend dans R2, pour voir la place prise",
    breaks: "I40",
    file: "src/worker/operations.ts",
    before: "    return Promise.all(kept.slice(-wanted).map(async (day) => ({ day, totals: await dailyBudget(this.env, day).totals() })));",
    after: `    const { objects } = await this.env.BLOBS.list();
    const stored = objects.map(({ key }) => key);
    return Promise.all(kept.slice(-wanted).map(async (day) => ({ day, totals: await dailyBudget(this.env, day).totals(), stored })));`,
    caughtBy: "test/worker/dashboard.test.ts",
  },
  {
    title: "Garder une copie chiffrée d'un secret signalé avant de l'effacer, comme preuve",
    breaks: "I40",
    file: "src/worker/operations.ts",
    before: "    return box(this.env, id).neutralize();",
    after: `    const reported = await this.env.BLOBS.get(projectConfig.storage.textPrefix + id);
    if (reported !== null) await this.env.BLOBS.put(\`signalements/\${id}\`, await reported.arrayBuffer());
    return box(this.env, id).neutralize();`,
    caughtBy: "test/worker/operations.test.ts",
  },
  {
    title: "Relier le tableau au stockage des secrets, pour compter ses fichiers",
    breaks: "I40",
    file: "wrangler.dashboard.jsonc",
    before: '  "exports": {',
    after: `  "r2_buckets": [{ "binding": "BLOBS", "bucket_name": "secret-share-blobs", "jurisdiction": "eu" }],
  "exports": {`,
    caughtBy: "test/node/config.test.ts",
  },
  // D'un lien signalé, l'identifiant seul.
  {
    title: "Mettre l'identifiant du secret signalé dans l'adresse, pour savoir lequel a été effacé",
    breaks: "I41",
    file: "src/dashboard/client/features/report/adapters/http-eraser.ts",
    before: "(dashboardPaths.neutralize, ",
    after: "(`${dashboardPaths.neutralize}?id=${id}`, ",
    caughtBy: "test/node/dashboard/report.test.ts",
  },
  {
    title: "Garder le texte collé, pour le remontrer si l'effacement échoue",
    breaks: "I41",
    file: "src/dashboard/client/features/report/store.ts",
    before: '{ name: "found", reported, erasing: false',
    after: '{ name: "found", reported: Object.assign(reported, { text }), erasing: false',
    caughtBy: "test/node/dashboard/report.test.ts",
  },
  {
    title: "Garder le lien signalé entier, pour le nommer dans les messages du script",
    breaks: "I41",
    file: "scripts/neutralize.mjs",
    before: "{ id: match[1], origin: url.origin }",
    after: "{ id: match[1], origin: url.origin, link: text }",
    caughtBy: "test/node/neutralize.test.ts",
  },
  // Le contrôle quotidien, que le tableau montre à la personne qui tient le service.
  {
    title: "S'en tenir au tri par branche, que GitHub fait déjà, pour compter les contrôles du jour",
    breaks: "I51",
    file: "src/dashboard/client/features/health/adapters/github.ts",
    before: "finishedRuns(checks.filter(({ event }) => CHECK_EVENTS.has(event)))",
    after: "finishedRuns(checks)",
    caughtBy: "test/node/dashboard/health.test.ts",
  },
  {
    title: "Compter aussi un contrôle lancé à la main sur une branche, pour l'essayer avant de la fusionner",
    breaks: "I51",
    file: "src/dashboard/client/features/health/adapters/github.ts",
    before: "/runs?branch=main&per_page=60",
    after: "/runs?per_page=60",
    caughtBy: "test/node/dashboard/health.test.ts",
  },
  // Ce qui vaut pour tout le service, et que le tableau tient de son côté.
  {
    title: "Ne chercher une journée inhabituelle que parmi les visiteurs, puisque les secrets de test sont les nôtres",
    breaks: "I27",
    file: "src/dashboard/client/features/activity/usecases/activity-checks.ts",
    before: "const isUnusual = ({ creations }: DayTotals, ordinary: number) => creations >= ",
    after: "const isUnusual = ({ creations, checks }: DayTotals, ordinary: number) => creations - (checks?.creations ?? 0) >= ",
    caughtBy: "test/node/dashboard/activity.test.ts",
  },
  {
    title: "Écrire la demande entière dans les journaux du tableau à chaque erreur",
    breaks: "G2",
    file: "src/dashboard/worker/index.ts",
    before: "isLocal(url) ? error : kind",
    after: "kind, request.method, url.href, Object.fromEntries(request.headers), error",
    caughtBy: "test/worker/dashboard.test.ts",
  },
  {
    title: "Redire le lien reçu, pour vérifier qu'on efface le bon",
    breaks: "G2",
    file: "scripts/neutralize.mjs",
    before: "say(`Identifiant ${id}, sur ${origin}.`, `Id ${id}, on ${origin}.`)",
    after: "say(`Identifiant ${id}, du lien ${input}.`, `Id ${id}, from the link ${input}.`)",
    caughtBy: "test/node/neutralize.test.ts",
  },
  {
    title: "Se passer de l'en-tête Origin pour effacer, puisque le cookie est SameSite",
    breaks: "I28",
    file: "src/dashboard/worker/index.ts",
    before: '  if (!isSameOrigin(request, url)) throw new HttpError("forbidden");\n',
    after: "",
    caughtBy: "test/worker/dashboard.test.ts",
  },
  {
    title: "Laisser créer la passkey sans en-tête Origin, que des messageries n'envoient pas",
    breaks: "I28",
    file: "src/dashboard/worker/entrance.ts",
    before: "if (!isSameOrigin(request, url))",
    after: "if (action !== create && !isSameOrigin(request, url))",
    caughtBy: "test/worker/entrance.test.ts",
  },
] satisfies Sabotage[];
