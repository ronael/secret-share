/**
 * La publication de l'image Docker, jouée dans une copie jetable : le vrai script, un vrai dépôt git, mais un
 * faux docker, un faux GitHub, et aucun réseau. Rien ne part, et aucun vrai jeton n'est lu. Chaque essai dit ce
 * qui doit l'arrêter, et qu'alors rien n'est parti. Avec le vrai Docker, c'est .github/workflows/image.yml.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { capture } from "../../scripts/cloudflare.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const bench = mkdtempSync(join(tmpdir(), "image-"));
const copy = join(bench, "copie");
const origin = join(bench, "origine.git");
const journal = join(bench, "journal");
const output = join(bench, "sortie");
/** Le dossier où le script pose ce qu'il doit effacer : ce qu'il sort de l'image, et les réglages qui portent le jeton. */
const passing = join(bench, "passage");
const TOKEN = "jeton-github-d-essai";
/** Le processeur de cette machine, comme Docker le nomme : seule l'image faite pour lui peut y démarrer. */
const OWN = process.arch === "x64" ? "amd64" : "arm64";

const AMD64 = `sha256:${"a".repeat(64)}`;
const ARM64 = `sha256:${"b".repeat(64)}`;
/** Ce que rend GitHub une fois l'image envoyée. Il finit par un saut de ligne : sans lui, l'empreinte serait une autre. */
const LIST = `{"schemaVersion":2,"manifests":[{"digest":"${AMD64}"},{"digest":"${ARM64}"}]}\n`;
const LIST_DIGEST = "sha256:f7cf9eef2105b97e814c73771bf39a5ef04612b467c24b65f005eda6668f590e";

/** Ce que l'image doit contenir, tel que la construction le rend. */
const SERVICE: Record<string, string> = { "main.mjs": "le service", "site/robots.txt": "les robots" };
const LICENCES: Record<string, string> = { LICENSE: "MIT", "THIRD_PARTY_NOTICES.md": "les autres" };

/** La CI de cette version : verte, après avoir joué tous les tests. */
const CI_RUN = JSON.stringify([{ databaseId: 1, status: "completed", conclusion: "success" }]);
const STEPS = ["Run pnpm install --frozen-lockfile", "Run pnpm check", "Run pnpm e2e"].map((name) => ({ name, conclusion: "success" }));

const TOOLS = {
  "bin/gh": `#!/bin/sh
echo "gh $* [jeton:\${GH_TOKEN:-non}]" >> "$JOURNAL"
case "$*" in
  "run list "*"--workflow ci.yml"*) printf '%s' "$CI_RUN" ;;
  "run view 1 "*) printf '%s' "$CI_JOBS" ;;
  "run download 1 "*) while [ $# -gt 0 ]; do [ "$1" = --dir ] && cp "$BENCH"/ci/*.json "$2"; shift; done ;;
  "api "*"/workflows/deploy.yml/runs?head_sha="*) echo "[7]" ;;
  "api "*"/runs/7/approvals"*) echo "$APPROVED" ;;
esac
`,
  "bin/docker": `#!/bin/sh
echo "$* [jeton:\${GH_TOKEN:-non}]\${DOCKER_CONFIG:+ [à part]}" >> "$JOURNAL"
# Combien de fois cette commande est déjà venue, celle-ci comprise.
times="$BENCH/fois/$(echo "$*" | cksum | tr -dc 0-9)"; echo >> "$times"; times=$(wc -l < "$times")
case "$*" in $FAILS) echo "docker a dit non" >&2; exit 1 ;; esac
case "$*" in $LATE) [ "$times" -gt 2 ] || { echo "not found" >&2; exit 1; } ;; esac
case "$*" in
  "image inspect --format {{.Architecture}} "*amd64) echo "$BUILT_FOR" ;;
  "image inspect --format {{.Architecture}} "*) echo arm64 ;;
  # Une image peut aussi être partie ailleurs, sous une autre empreinte.
  *RepoDigests*amd64) echo '["autre.example/coffre@sha256:0","ghcr.io/exemple/coffre@${AMD64}"]' ;;
  *RepoDigests*) echo '["ghcr.io/exemple/coffre@${ARM64}"]' ;;
  "create "*amd64) echo contenant-amd64 ;;
  "create "*) echo contenant-arm64 ;;
  "cp contenant-"*) from="\${2#contenant-}"; cp -R "$BENCH/image/\${from%%:*}\${from#*:}" "$3/" ;;
  "run "*) echo essai ;;
  "inspect "*) if [ -e "$BENCH/vu" ]; then echo "$STATE"; else echo "running starting"; touch "$BENCH/vu"; fi ;;
  "logs "*) echo "il manque un réglage" >&2 ;;
  "login "*) echo "reçu : $(cat)" >> "$JOURNAL"; echo réglages > "$DOCKER_CONFIG/config.json" ;;
  "buildx imagetools inspect "*) if [ "$times" -le 2 ] && [ -n "$BEFORE" ]; then printf '%s' "$BEFORE"; else printf '%s' "$LIST"; fi ;;
esac
`,
  // Une attente d'une seconde en dure un millième : ici, personne ne démarre.
  "vite.mjs": `import { syncBuiltinESMExports } from "node:module";
import timers from "node:timers/promises";
const wait = timers.setTimeout;
timers.setTimeout = (ms, value, options) => wait(ms / 1000, value, options);
syncBuiltinESMExports();
`,
};

function write(path: string, text: string, mode = 0o644) {
  mkdirSync(dirname(join(bench, path)), { recursive: true });
  writeFileSync(join(bench, path), text, { mode });
}

const PATH = [join(bench, "bin"), dirname(process.execPath), process.env.PATH].join(":");
const QUIET = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "banc", GIT_AUTHOR_EMAIL: "banc@coffre.example", GIT_COMMITTER_NAME: "banc", GIT_COMMITTER_EMAIL: "banc@coffre.example" };

function git(...args: string[]): string {
  const { status, stdout, stderr } = capture("git", ["-C", copy, ...args], { ...process.env, ...QUIET });
  if (status !== 0) throw new Error(`git ${args.join(" ")} : ${stderr}`);
  return stdout;
}

/** L'étiquette que pose une mise en ligne, sur ce commit. */
function tag(name: string, commit = "HEAD") {
  git("tag", name, commit);
  git("push", "--quiet", "origin", `refs/tags/${name}`);
}

/** Un commit qui suit la version en ligne, ou qui n'a rien à voir avec elle. */
const next = () => git("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "La suite");
const stranger = () => git("commit-tree", "HEAD^{tree}", "-m", "Un commit d'ailleurs");

/** Met cette valeur à la place de la nôtre, ou de celle d'une copie du projet, dans les réglages de ce banc. */
function set(file: "index.ts" | "instance.ts", key: string, value: string) {
  const path = `src/project/config/${file}`;
  write(`copie/${path}`, readFileSync(join(root, path), "utf8").replace(new RegExp(String.raw`(\b${key}: )(?:null|"[^"]*")`), `$1${value}`));
}

/** Ce que rend un essai : son code, ce qu'il a dit, ce que docker et gh ont reçu, ce qui est parti, et ce qu'il laisse derrière lui. */
function image(args: string[] = ["--publish"], changed: Record<string, string> = {}) {
  for (const file of [journal, output]) writeFileSync(file, "");
  rmSync(join(bench, "vu"), { force: true });
  rmSync(join(bench, "fois"), { recursive: true, force: true });
  mkdirSync(join(bench, "fois"));
  const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/image.mjs", ...args], {
    cwd: copy,
    encoding: "utf8",
    timeout: 60_000,
    env: {
      ...QUIET,
      PATH,
      HOME: bench,
      TMPDIR: passing,
      LC_ALL: "fr_FR.UTF-8",
      BENCH: bench,
      JOURNAL: journal,
      NODE_OPTIONS: `--import=${join(bench, "vite.mjs")}`,
      GITHUB_ACTIONS: "true",
      GITHUB_ACTOR: "exemple",
      GITHUB_OUTPUT: output,
      GH_TOKEN: TOKEN,
      CI_RUN,
      CI_JOBS: JSON.stringify({ jobs: [{ name: "check", steps: STEPS }] }),
      APPROVED: "1",
      FAILS: "jamais",
      LATE: "jamais",
      BUILT_FOR: "amd64",
      STATE: "running healthy",
      LIST,
      BEFORE: "",
      ...changed,
    },
  });
  const lines = readFileSync(journal, "utf8").split("\n").filter(Boolean);
  const [asked, journaled] = [lines.filter((line) => line.startsWith("gh ")), lines.filter((line) => !line.startsWith("gh "))];
  const calls = journaled.map((call) => call.replace(/ \[.*/, ""));
  return { status, said: stdout + stderr, asked, journaled, calls, sent: calls.filter((call) => /^(?:login|push|buildx) /.test(call)), signed: readFileSync(output, "utf8"), left: readdirSync(passing) };
}

/** Le service, tel que cette machine-ci le construirait : ce que l'image publiée doit contenir vient pourtant de la CI. */
function buildHere() {
  for (const [path, text] of Object.entries(SERVICE)) write(`copie/dist/server/${path}`, text);
}

/** La liste que la CI garde de ce qu'elle a construit : le site, le tableau de bord, et ce service-ci. */
function listFromCi(service = SERVICE) {
  const files = { "client/index.html": "<p>site</p>", ...Object.fromEntries(Object.entries(service).map(([path, text]) => [`server/${path}`, text])) };
  write("ci/deployment.json", JSON.stringify(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, createHash("sha256").update(text).digest("hex")]))));
  write("ci/manifest.json", "{}");
}

beforeAll(() => {
  for (const path of ["scripts", "src/project", "src/shared", "package.json", ".gitignore"]) cpSync(join(root, path), join(copy, path), { recursive: true });
  for (const [path, text] of Object.entries(TOOLS)) write(path, text, path.startsWith("bin/") ? 0o755 : 0o644);
  for (const [path, text] of Object.entries(LICENCES)) write(`copie/${path}`, text);
  mkdirSync(passing);
  set("instance.ts", "sourceUrl", '"https://github.com/exemple/coffre"');
  set("index.ts", "image", '"ghcr.io/exemple/coffre"');
  capture("git", ["init", "--quiet", "--bare", "--initial-branch", "main", origin]);
  git("init", "--quiet", "--initial-branch", "main");
  git("add", "--all");
  git("commit", "--quiet", "--message", "La version d'avant");
  git("commit", "--quiet", "--allow-empty", "--message", "La version en ligne");
  git("remote", "add", "origin", origin);
});
afterAll(() => rmSync(bench, { recursive: true, force: true }));

beforeEach(() => {
  rmSync(join(copy, "dist"), { recursive: true, force: true });
  rmSync(join(bench, "image"), { recursive: true, force: true });
  listFromCi();
  for (const architecture of ["amd64", "arm64"]) {
    for (const [path, text] of Object.entries({ ...SERVICE, ...LICENCES })) write(`image/${architecture}/app/${path}`, text);
    mkdirSync(join(bench, "image", architecture, "data"));
  }
  git("fetch", "--quiet", "--tags", "origin");
  for (const name of git("tag", "--list").split("\n").filter(Boolean)) {
    git("push", "--quiet", "--delete", "origin", `refs/tags/${name}`);
    git("tag", "--delete", name);
  }
  tag("deploy-20251201-0000", "HEAD^");
  tag("deploy-20260101-0000");
});

describe("publier l'image", () => {
  it("construit pour les deux processeurs, compare et démarre d'abord, puis envoie, et rend l'empreinte à signer", () => {
    const { status, said, calls, sent, signed } = image();
    expect(status, said).toBe(0);
    const commit = git("rev-parse", "HEAD");
    expect(calls.filter((call) => call.startsWith("build "))).toEqual([
      `build --load --platform linux/amd64 --provenance=false --build-arg SOURCE_COMMIT=${commit} --label org.opencontainers.image.source=https://github.com/exemple/coffre --label org.opencontainers.image.revision=${commit} --tag secret-share-trial:amd64 .`,
      `build --load --platform linux/arm64 --provenance=false --build-arg SOURCE_COMMIT=${commit} --label org.opencontainers.image.source=https://github.com/exemple/coffre --label org.opencontainers.image.revision=${commit} --tag secret-share-trial:arm64 .`,
    ]);
    // Démarrée comme le fait compose.yaml : sans droit, sans rien pouvoir changer d'elle-même, et sans réseau.
    expect(calls.filter((call) => call.startsWith("run "))).toEqual([
      `run --detach --read-only --cap-drop ALL --security-opt no-new-privileges:true --network none --volume /data --env SITE_NAME=Essai --env SITE_DOMAIN=localhost --env SITE_OPERATOR=Essai --env SITE_CONTACT=essai@coffre.example secret-share-trial:${OWN}`,
    ]);
    expect(calls.findLastIndex((call) => /^(?:build|create|cp|run|inspect) /.test(call))).toBeLessThan(calls.indexOf(sent[0] ?? ""));
    expect(sent).toEqual([
      "login ghcr.io --username exemple --password-stdin",
      "push ghcr.io/exemple/coffre:latest-amd64",
      "push ghcr.io/exemple/coffre:latest-arm64",
      `buildx imagetools create --tag ghcr.io/exemple/coffre:deploy-20260101-0000 --tag ghcr.io/exemple/coffre:latest ghcr.io/exemple/coffre@${AMD64} ghcr.io/exemple/coffre@${ARM64}`,
      "buildx imagetools inspect --raw ghcr.io/exemple/coffre:latest",
    ]);
    // Ce qui part est ce qui vient d'être essayé.
    expect(calls.filter((call) => call.startsWith("tag "))).toEqual([
      "tag secret-share-trial:amd64 ghcr.io/exemple/coffre:latest-amd64",
      "tag secret-share-trial:arm64 ghcr.io/exemple/coffre:latest-arm64",
    ]);
    expect(signed).toBe(`name=ghcr.io/exemple/coffre\ndigest=${LIST_DIGEST}\n`);
  });

  it("ne donne le jeton qu'à gh, et à « docker login » par son entrée, et l'efface même quand l'envoi échoue", () => {
    for (const changed of [{}, { FAILS: "push*" }]) {
      const { said, asked, journaled, left } = image(["--publish"], changed);
      expect(asked.length).toBeGreaterThan(3);
      for (const line of asked) expect(line).toContain(`[jeton:${TOKEN}]`);
      expect(journaled.filter((line) => line.includes(TOKEN))).toEqual([`reçu : ${TOKEN}`]);
      expect(said).not.toContain(TOKEN);
      // Les réglages où docker l'écrit sont à part de ceux de la machine : ils servent à tout ce qui parle à GitHub, et à rien d'autre.
      const apart = journaled.filter((line) => line.endsWith("[à part]"));
      expect(apart.length).toBeGreaterThan(1);
      expect(apart).toEqual(journaled.filter((line) => /^(?:login|push|buildx) /.test(line)));
      expect(left).toEqual([]);
    }
  });

  it("redemande à GitHub ce qu'il vient de recevoir, quand il tarde à le connaître ou donne encore l'ancien", () => {
    const create = `buildx imagetools create --tag ghcr.io/exemple/coffre:deploy-20260101-0000 --tag ghcr.io/exemple/coffre:latest ghcr.io/exemple/coffre@${AMD64} ghcr.io/exemple/coffre@${ARM64}`;
    const inspect = "buildx imagetools inspect --raw ghcr.io/exemple/coffre:latest";
    const late = image(["--publish"], { LATE: "buildx*" });
    expect(late.status, late.said).toBe(0);
    expect(late.sent.slice(3)).toEqual([create, create, create, inspect, inspect, inspect]);
    // Celle de la dernière fois, que GitHub peut servir encore quelques secondes.
    const stale = image(["--publish"], { BEFORE: LIST.replace(AMD64, `sha256:${"c".repeat(64)}`) });
    expect(stale.status, stale.said).toBe(0);
    expect(stale.sent.slice(3)).toEqual([create, inspect, inspect, inspect]);
    for (const { signed } of [late, stale]) expect(signed).toBe(`name=ghcr.io/exemple/coffre\ndigest=${LIST_DIGEST}\n`);
  });

  it("refuse hors de GitHub, sans dire où refaire une image que personne n'a demandée", () => {
    const { status, said, asked, calls } = image(["--publish"], { GITHUB_ACTIONS: "" });
    expect({ status, asked, calls }).toEqual({ status: 1, asked: [], calls: [] });
    expect(said).toContain("--publish ne sert que dans le workflow image.yml");
    expect(said).not.toContain("Re-run failed jobs");
  });

  it.each<[string, () => void, Record<string, string>, string]>([
    ["si une autre version a été mise en ligne depuis : « latest » reviendrait en arrière", () => tag("deploy-20260202-0000", next()), {}, "deploy-20260202-0000"],
    ["si une étiquette reposée sur cette version fait croire qu'aucune autre ne l'a suivie", () => {
      tag("deploy-20260202-0000", next());
      tag("deploy-20260303-0000");
    }, {}, "deploy-20260202-0000"],
    ["si cette machine ignore l'histoire d'une autre mise en ligne, qui a pu suivre celle-ci", () => {
      const [tree, head] = git("rev-parse", "HEAD^{tree}", "HEAD").split("\n") as [string, string];
      // Un message à lui : créé dans la même seconde que « La suite », il aurait sinon le même numéro, que cette machine connaît.
      const unknown = capture("git", ["-C", origin, "commit-tree", tree, "-p", head, "-m", "Une suite inconnue ici"], { ...process.env, ...QUIET }).stdout;
      capture("git", ["-C", origin, "update-ref", "refs/tags/deploy-20260202-0000", unknown]);
    }, {}, "il manque à cette machine l'histoire d'une mise en ligne"],
    ["si cette version n'est pas encore en ligne", () => git("push", "--quiet", "--delete", "origin", "refs/tags/deploy-20260101-0000"), {}, "cette version n'est pas en ligne"],
    ["si GitHub ne dit pas ce qui est en ligne", () => git("remote", "set-url", "origin", join(bench, "ailleurs")), {}, "git ls-remote"],
    ["si personne n'a approuvé la mise en ligne : n'importe qui peut en avoir posé l'étiquette", () => undefined, { APPROVED: "0" }, "personne n'a approuvé deploy-20260101-0000"],
    ["si la CI de cette version n'a pas tourné", () => undefined, { CI_RUN: "[]" }, "la CI n'a pas tourné"],
    ["si la CI a construit autre chose, même si cette machine rend la même image", () => {
      buildHere();
      listFromCi({ ...SERVICE, "main.mjs": "autre chose" });
    }, {}, "app/main.mjs"],
    ["si la liste de la CI ne dit rien du service", () => listFromCi({}), {}, "app/main.mjs, app/site/robots.txt"],
    ["si la construction échoue", () => undefined, { FAILS: "build*arm64*" }, "docker build"],
    ["si docker rend l'image d'un autre processeur", () => undefined, { BUILT_FOR: "arm64" }, "au lieu de amd64"],
    ["si un fichier a changé", () => write("image/amd64/app/main.mjs", "piégé"), {}, "app/main.mjs"],
    ["si un fichier a changé pour l'autre processeur, qui ne démarre pas ici", () => write("image/arm64/app/site/robots.txt", "piégé"), {}, "app/site/robots.txt"],
    ["si un fichier est en trop, même caché", () => write("image/arm64/app/.npmrc", "x"), {}, "app/.npmrc"],
    ["s'il manque une licence", () => rmSync(join(bench, "image/amd64/app/LICENSE")), {}, "app/LICENSE"],
    ["si des données y sont déjà", () => write("image/amd64/data/secrets.sqlite", "x"), {}, "data/secrets.sqlite"],
    ["si un lien y remplace un fichier, même quand il mène ici au même contenu", () => {
      buildHere();
      rmSync(join(bench, "image/arm64/app/main.mjs"));
      symlinkSync(join(copy, "dist/server/main.mjs"), join(bench, "image/arm64/app/main.mjs"));
    }, {}, "app/main.mjs"],
    ["si le service s'arrête en démarrant", () => undefined, { STATE: "exited starting" }, "il manque un réglage"],
    ["si le service ne se dit jamais prêt", () => undefined, { STATE: "running starting" }, "ne démarre pas"],
  ])("refuse, sans rien envoyer ni faire signer, %s", (_, prepare, changed, reason) => {
    prepare();
    try {
      const { status, said, calls, sent, signed, left } = image(["--publish"], changed);
      expect(said).toContain(reason);
      expect({ status, sent, signed, left }).toEqual({ status: 1, sent: [], signed: "", left: [] });
      // La personne voit un lancement rouge : elle doit savoir que son site, lui, va bien, et où refaire l'image.
      expect(said).toContain("Le site n'est pas touché. Si la panne est passagère, « Re-run failed jobs », sur cette page, refait l'image");
      // Aucun contenant ne reste, ni pour lire, ni pour essayer.
      const created = calls.flatMap((call) => /^create .*:(\w+)$/.exec(call)?.[1] ?? []).map((architecture) => `rm contenant-${architecture}`);
      const started = calls.filter((call) => call.startsWith("run ")).map(() => "rm --force --volumes essai");
      expect(calls.filter((call) => call.startsWith("rm "))).toEqual([...created, ...started]);
    } finally {
      git("remote", "set-url", "origin", origin);
    }
  });

  it.each<[string, () => void]>([
    ["datée de l'avenir", () => tag("deploy-20991231-2359", next())],
    ["reposée sur une version d'avant", () => tag("deploy-20260202-0000", "HEAD^")],
    ["posée hors de l'histoire de cette version", () => tag("deploy-20260202-0000", stranger())],
  ])("n'est pas bloqué par une étiquette %s", (_, prepare) => {
    prepare();
    const { status, said, sent } = image();
    expect(status, said).toBe(0);
    expect(sent.join("\n")).toContain("--tag ghcr.io/exemple/coffre:deploy-20260101-0000 ");
  });

  it.each([
    ["autre chose que ce qui vient de partir", LIST.replace(ARM64, `sha256:${"c".repeat(64)}`)],
    ["une seule image, et non une liste", '{"schemaVersion":2,"layers":[]}'],
  ])("ne fait rien signer si GitHub donne encore, au bout d'une minute, %s", (_, list) => {
    const { status, said, sent, signed } = image(["--publish"], { LIST: list });
    expect({ status, signed }).toEqual({ status: 1, signed: "" });
    expect(said).toContain("ghcr.io/exemple/coffre:latest n'est pas l'image qui vient de partir");
    expect(sent.filter((call) => call.startsWith("buildx imagetools inspect "))).toHaveLength(7);
  });

  it("ne construit ni ne signe rien chez qui ne publie pas d'image", () => {
    set("index.ts", "image", "null");
    try {
      expect(image()).toMatchObject({ status: 0, asked: [], calls: [], signed: "" });
    } finally {
      set("index.ts", "image", '"ghcr.io/exemple/coffre"');
    }
  });
});

describe("essayer l'image, sur un poste ou pour une pull request", () => {
  beforeEach(buildHere);

  it("la compare à ce qui vient d'être construit et la démarre, puis n'en laisse rien, sans étiquette ni jeton, ni rien demander à GitHub", () => {
    git("push", "--quiet", "--delete", "origin", "refs/tags/deploy-20260101-0000");
    const { status, said, asked, calls, sent, signed } = image([], { GITHUB_ACTIONS: "", GH_TOKEN: "" });
    expect(status, said).toBe(0);
    expect(calls.filter((call) => /^(?:build|run) /.test(call))).toHaveLength(3);
    expect({ asked, sent, signed }).toEqual({ asked: [], sent: [], signed: "" });
    expect(calls.at(-1)).toBe("image rm secret-share-trial:amd64 secret-share-trial:arm64");
  });

  it("échoue pour un seul fichier de différence, sans parler du site en ligne", () => {
    write("image/arm64/app/main.mjs", "autre");
    const { status, said } = image([]);
    expect(status).toBe(1);
    expect(said).toContain("app/main.mjs");
    expect(said).not.toContain("Le site n'est pas touché");
  });
});
