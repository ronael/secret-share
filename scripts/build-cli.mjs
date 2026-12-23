// Construit l'outil en ligne de commande (src/cli) dans dist/cli : un seul fichier JavaScript, sans
// dépendance, et ce qu'il faut pour le publier sur npm. Comme pour le site, la sortie ne dépend que
// du commit : n'importe qui retrouve les mêmes octets, dont dist/cli-manifest.json donne l'empreinte.
import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { cliConfig, projectConfig } from "../src/project/config/index.ts";
import { commitOf } from "./commit.mjs";
import { say } from "./language.mjs";

const FILE = `${cliConfig.command}.mjs`;

/** Ce que npm lit du paquet. Celui du dépôt reste « private » : il ne se publie pas par erreur. */
function packageJson({ license, type, engines }) {
  const { sourceUrl, domain } = projectConfig;
  return {
    name: cliConfig.command,
    version: cliConfig.version,
    description: cliConfig.description,
    keywords: ["secret", "password", "one-time", "share", "encryption", "cli"],
    homepage: `https://${domain}`,
    ...(sourceUrl === null ? {} : { bugs: `${sourceUrl}/issues`, repository: { type: "git", url: `git+${sourceUrl}.git`, directory: "src/cli" } }),
    license,
    type,
    bin: { [cliConfig.command]: FILE },
    engines,
  };
}

/** @param {string} root  la racine du dépôt */
export async function buildCli(root) {
  const out = join(root, "dist", "cli");
  await mkdir(out, { recursive: true });
  const project = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const node = project.engines.node.replace(/^\D+/, "");
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: ["src/cli/main.ts"],
    outfile: join(out, FILE),
    bundle: true,
    platform: "node",
    format: "esm",
    target: `node${node}`,
    charset: "utf8",
    // Lisible : c'est du code qui voit des secrets, et chacun peut vouloir le relire avant de le lancer.
    minify: false,
    legalComments: "none",
    banner: { js: `#!/usr/bin/env node\n// ${projectConfig.name.display} · ${projectConfig.sourceUrl ?? projectConfig.domain} · ${project.license}` },
    define: { BUILD_COMMIT: JSON.stringify(commitOf(root)), NODE_NEEDED: JSON.stringify(node) },
    metafile: true,
    logLevel: "warning",
  });
  const foreign = Object.keys(metafile.inputs).filter((path) => !path.startsWith("src/"));
  if (foreign.length > 0) throw new Error(say(`L'outil ne doit dépendre de rien : ${foreign.join(", ")}`, `The tool must depend on nothing: ${foreign.join(", ")}`));
  await chmod(join(out, FILE), 0o755);

  await writeFile(join(out, "package.json"), `${JSON.stringify(packageJson(project), null, 2)}\n`);
  for (const readme of ["README.md", "README.fr.md"]) await copyFile(join(root, "src/cli", readme), join(out, readme));
  await copyFile(join(root, "LICENSE"), join(out, "LICENSE"));

  const manifest = {};
  for (const name of (await readdir(out)).toSorted()) {
    manifest[`/${name}`] = createHash("sha256").update(await readFile(join(out, name))).digest("hex");
  }
  await writeFile(join(root, "dist", "cli-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}
