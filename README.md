# Read Once Secret

English · [Français](README.fr.md)

Send a password, a piece of text or a file through a link that opens only once. The content is encrypted in the sender's browser, and the key travels in the link, after the `#`: browsers never send that part to the server. The server keeps only ciphertext, erases it as soon as it has been read, or when it expires, and cannot decrypt anything: stolen, its storage yields only noise.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.webp">
  <img src="docs/images/home-light.webp" alt="The home page: “One link, one read. The server reads nothing.” Next to it, the form that encrypts the secret in the browser before creating its link.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/envelope-dark.webp">
  <img src="docs/images/envelope-light.webp" alt="What the recipient sees: “A secret awaits you. It's erased once read.” A sealed envelope, the expiry time and the “Open the secret” button.">
</picture>

The site speaks English and French: it opens in the browser's language, and a button at the top of the page switches to the other one.

## How the secret is protected

The browser draws a random 32-byte key and encrypts the content with AES-256-GCM. Every text is padded to 64 KiB, so a four-digit code and a full page have the same encrypted size; a file is encrypted in 64 KiB records, name and size included. The server therefore learns nothing about the length of a text, and the size of a file only to within 64 KiB. From the same key, the browser derives an opening token (HKDF-SHA-256). The server keeps only its hash and receives the token itself only at opening: enough to refuse it, never enough to decrypt.

A secret's address is drawn at random by the server. Nobody chooses it, not even the person who creates the secret: a link that has been used can never be used again to deliver something else.

An optional passphrase is mixed into the key (PBKDF2-SHA-256, 600,000 iterations). After 5 wrong attempts the secret is destroyed: an intercepted link is no longer enough.

Before opening, the page only asks whether the secret is still waiting. A link already read or expired says so right away, with the reason, before anyone has to click. If the connection drops during the opening, the same page can try again for 15 minutes, longer for a large file (27 minutes for 100 MB); for any other, the secret has already been opened. The server erases the content as soon as the page confirms it has received it, or when that time runs out. An opened text hides as soon as you switch to another tab or app, and takes a click to show again.

The link can be copied, shared, or shown as a QR code, to go from a computer to a phone without a chat app. The code is computed in the page: no library and no service sees the link.

The sender keeps a second link, for status. It says whether the secret is still waiting or has been opened, and can erase it as long as nobody has read it, after sending it to the wrong person for example. It does not contain the key: it can neither open nor read the secret.

On the server side, everything runs on Cloudflare: a Worker, one Durable Object per secret, which counts attempts and erases the content at the right time, and R2 storage located in the European Union. [docs/security.md](docs/security.md) details what remains readable if part of the chain is compromised, the limits of the approach and what to check over time.

## Try it locally

You need Node 22.18 or later (`.nvmrc` gives the CI's version), and pnpm through Corepack (`corepack enable`), which picks the version pinned in `package.json`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

The site opens at <http://localhost:8787>, with the creation form at the top of the home page. If you restrict creation (see “Host your own instance”), it moves to <http://localhost:8787/new>; locally only, `.dev.vars` then lifts the Cloudflare Access check, and the Worker accepts that only for a localhost address.

`pnpm dev:dashboard` also opens the private dashboard of whoever runs the service, at <http://localhost:8788>. To see it filled without waiting for real figures, <http://localhost:8788/example> shows invented ones; the end of the address picks the situation (`#alerte`, `#nouveau`, `#panne`…). The real one asks for a passkey, even locally: the terminal prints the link that creates a test one.

## Verify

`pnpm check` runs everything the CI runs: the types, the linter, the tests of the encryption and of the creation and opening flows under Node, the Worker tests in Cloudflare's runtime, and the build.

The build is reproducible: from the same commit, anyone gets exactly the same bytes. The footer shows that commit; so start from a clone of the repository, not from a ZIP archive, which does not know it. `dist/manifest.json` lists the hash of every file served, the CI publishes its own on every commit, and `pnpm live-check https://<domain>` compares a live site with your build in Google Chrome, file by file, security headers included, then creates a test secret there, opens it and checks its status. `pnpm e2e` runs the same check on a local Worker; the CI runs it on every commit. This check sees a mistake or a crude change, not a careful attacker: [docs/security.md](docs/security.md#the-limits) explains why. To check what your own browser received, on a visit nothing tells apart from any other, `pnpm live-check --har export.har` compares the Network tab's HAR export with the build, offline; [docs/security.md](docs/security.md#check-your-own-visit) explains how to make the export.

To verify the live version, build the latest deployment, not `main`, which may have moved on since. Every deployment leaves a `deploy-…` tag, created once the live site is checked, and its run of the “Deploy” workflow, in the Actions tab, says who approved it. The tags from before 24 December 2026 are signed, with the public key in `.github/deploy-key.asc`. To compare the site with the latest deployment:

```bash
tag=$(git describe --tags --match 'deploy-*' --abbrev=0)
git checkout "$tag" && pnpm install --frozen-lockfile && pnpm live-check https://<domain>
```

For a single file, there is no need to build: GitHub signs the hash of every file the CI builds from `main`. Save a file from the site, then, with GitHub's command line and any account:

```bash
gh attestation verify app-….js --repo ronael/secret-share --source-ref refs/heads/main
```

[docs/security.md](docs/security.md#check-your-own-visit) says what this proves, and what it does not.

## How the code is organized

The encryption is in `src/crypto` (WebCrypto only, no dependency), the shared protocol in `src/shared`, the Worker and the Durable Objects in `src/worker`.

The interface, in `src/client`, is written in React, with Motion for animation and Tailwind CSS for styling. The design system is in `src/client/design-system`; each screen (`landing`, `create`, `open`, `follow`) is a feature with its HTTP adapter, its use cases, its state and its components. Only `src/client/main.tsx` assembles them.

The dashboard, in `src/dashboard`, is another page and another Worker, built separately into `dist/dashboard`. It follows the same rules and reuses the site's parts, never its screens. It talks to the service only through `src/worker/operations.ts`.

Each feature keeps its texts in `messages/en.ts` and `messages/fr.ts`, side by side. The French file is the reference: the types reject an English dictionary that lacks a text. `src/client/i18n` picks the language, writes sizes, dates and durations the local way, and remembers, on the device, the language chosen with the button.

`test/node/architecture.test.ts` enforces these boundaries: a feature does not import another, only adapters talk to the network, no HTML is inserted from strings, randomness and encryption go through WebCrypto. The Content Security Policy forbids any script or style from elsewhere.

Everything that defines the application (name, languages, durations, limits, encryption settings) lives in `src/project/config/index.ts`. A test checks that the domains there match those in `wrangler.jsonc` and `wrangler.dashboard.jsonc`.

## Host your own instance

Deployment runs on GitHub, after your approval, which you can give from your phone. No secret is in the repository: the Cloudflare token lives only in the repository's `production` environment, which gives it only to a workflow started on `main`, once you have approved it. The scripts speak your system's language, English or French.

1. Create a Cloudflare account dedicated to the service, with an email address used only for it, a passkey and two-factor authentication. The free plan is enough to start: [docs/security.md](docs/security.md#open-to-everyone) says what it allows.
2. Buy the domain in that account, or add its zone. In the zone's settings, turn off everything that rewrites pages or adds something to them: Email Address Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Web Analytics, Zaraz, Bot Fight Mode, Speed Brain, and Network Error Logging, which makes the visitors' browser send reports to Cloudflare. The integrity check would fail otherwise, and that is on purpose. Turn on Always Use HTTPS: Cloudflare serves the page without going through the Worker, and this option is what redirects it when it is requested in plain HTTP. Require at least TLS 1.2, turn on DNSSEC and, since the domain sends no email, publish a DMARC policy of `p=reject`: nobody will be able to write in its name. So that `www.<domain>` leads to the site, add a proxied `www` DNS record (an AAAA to `100::` is enough) and a 301 redirect rule to `https://<domain>` (template “Redirect from WWW to root”). Finally, turn on Certificate Transparency Monitoring: Cloudflare then warns you of every certificate issued for the domain, and a fake certificate would allow a perfect copy of the site.
3. Choose who can create secrets, with `projectConfig.creation` in `src/project/config/index.ts`.
   - `"public"`, the shipped setting: anyone, from the home page, at most 10 secrets per minute per IP address, and 3,000 secrets per day for the whole service, including 20 GB of files. The numbers are set in `limits.creationsPerMinute` (and `ratelimits` in `wrangler.jsonc`; a test checks that they agree) and in `limits.daily`. You then need an address for reporting an abusive link, in `contact.abuse`: Cloudflare Email Routing can forward `abuse@<domain>` to your inbox, and `pnpm neutralize` erases a reported link without opening it. The legal notice, at `/legal`, says who publishes and hosts the site, what is forbidden and what is kept: the shipped text is that of a private individual who stays anonymous, hosted by Cloudflare. Adapt it to your case, in `projectConfig.legal` and `src/client/features/legal/messages`. First read what this commits you to, in [docs/security.md](docs/security.md#open-to-everyone).
   - `"private"`: only the people Cloudflare Access lets in, on `/new`; the home page then offers a demo that sends nothing. In Zero Trust, create the team, then a “Self-hosted” application on the paths `<domain>/new` and `<domain>/api/new`, with a rule that admits only the people allowed to create secrets. Note the “Application Audience (AUD) Tag”. The Worker checks the Access token itself: a configuration mistake blocks creation, it does not open it.
4. Create the storage in the European Union: in the Cloudflare dashboard, R2 Object Storage, a bucket named `secret-share-blobs`, as in `wrangler.jsonc`, with the “European Union (EU)” jurisdiction. Every deployment applies the rule in `r2-lifecycle.json` to it: the storage itself deletes anything older than 8 days. It is only a safety net, since the Worker erases each secret much earlier.
5. Fork this repository on GitHub. On a fork, GitHub leaves workflows off: open the Actions tab and enable them, otherwise neither the CI nor the daily check runs. The CI then runs on every commit to `main`. If your fork copied this repository's `deploy-…` tags, delete them: they record its deployments, not yours.
6. In the fork's settings, Environments, create the `production` environment. Tick “Required reviewers” and add your account. Leave two boxes unticked: “Prevent self-review”, or you could not approve what you start yourself, and “Allow administrators to bypass configured protection rules”. Under “Deployment branches and tags”, allow `main` only. Required reviewers need a public repository, unless you have GitHub Enterprise.

   Then create a Cloudflare API token from the “Edit Cloudflare Workers” template, limited to the account and to the domain's zone, with an expiry date. Paste it straight into this environment's secrets, named `CLOUDFLARE_API_TOKEN`, and keep it nowhere else. Whoever controls your GitHub account can approve a deployment: protect it with a passkey too.
7. Fill in the values the deployment script asks for: `account_id`, the domain (in `wrangler.jsonc` and in `projectConfig.domain`), `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in `wrangler.jsonc` if creation is restricted, then, in `src/project/config/index.ts`, `deployConfig.githubRepo` and `projectConfig.sourceUrl`. Commit, push, wait for a green CI.
8. Run the dry run, then the deployment:

   ```bash
   pnpm deploy:dry-run
   ```

   ```bash
   pnpm deploy:prod
   ```

   The script checks what it can without building anything, starts the “Deploy” workflow on GitHub and gives the address where you approve it; on a phone, that page is enough. Without a computer at hand, the workflow's “Run workflow” button, in the Actions tab, does the same. The first time, the deployment also reserves a `workers.dev` name, drawn from the domain and public: Cloudflare requires one from every account before any upload, even if the site never uses it. Wait for the end before opening the site: looked up too early, a brand-new address stays unreachable from your network for half an hour.

9. The site answers only over HTTPS and asks browsers never to call it any other way. To make that true from the very first visit, submit the domain to <https://hstspreload.org>. Do it only if all its subdomains will stay on HTTPS: getting out takes months.
10. On launch day, set `projectConfig.preview.indexed` to `true`: the page stops asking search engines to ignore it. The title, description and image a messaging app shows when a link is pasted come from the same config; after changing that title or the site's colours, redraw the image with `pnpm preview-image`.

If Cloudflare refuses the European jurisdiction for Durable Objects on your plan, set `DO_JURISDICTION` to `none` in `wrangler.jsonc` and adapt the configuration test. The R2 storage stays in the European Union; the Durable Objects, which hold only hashes and dates, are then no longer kept there.

### The dashboard

`https://dashboard.<domain>` first says, in one sentence, whether anything needs your attention: the site no longer answers, the daily check failed or stopped, the daily limit is close, usage is out of the ordinary. It then shows the usage of the last thirty days, in numbers only, and erases a reported link without opening it. Its page asks GitHub without an account, which requires a public repository.

It opens with a passkey and nothing else: no password, no email, no account to create. You create it once, and your password manager or your device keeps it.

1. In `wrangler.dashboard.jsonc`, fill in `account_id` and the address, the same as `dashboardConfig.domain` in `src/project/config/index.ts`.
2. Commit, push, wait for a green CI, then run the deployment: the dashboard goes last, once the site is live and checked.
3. From your machine, run `pnpm passkey`, then approve the “Passkey link” workflow as you would a deployment, without waiting: the link works once, within the hour after the command. The script then prints it; open it in the browser where you want to create the passkey. Its code never leaves your machine: GitHub, whose log is public, sees only its hash.

If you lose the passkey, or want to change it, do step 3 again. The new one replaces the old one and closes the open sessions.

### Later versions

Commit, push to `main`, wait for a green CI, then run `pnpm deploy:prod`, or the “Run workflow” button of the “Deploy” workflow, from any device. Before your approval, the run's page shows the commits since the last deployment and the state of the CI. Once approved, the deployment checks that `main` has not moved, that the previous one was approved too, and that the files it builds are exactly the CI's. Then it deploys, checks the live site, goes back by itself to the previous version if the check fails, and creates the `deploy-…` tag. If it stops along the way, run it again: the same version goes out.

`pnpm deploy:prod` runs the script of your copy of the repository. If someone else may have pushed code to it, look at what is coming before you pull it (`git fetch`, then `git diff HEAD origin/main`), or start the deployment from the Actions tab: nothing then runs on your machine.

Every day, `.github/workflows/integrity.yml` checks that the latest deployment was approved, rebuilds it and compares it with the live site. If they differ, GitHub warns you by email.

## Contributing

Issues and pull requests are welcome, in English or French. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to prepare a change and what the CI checks. A vulnerability is reported privately, never in a public issue: the steps are in [SECURITY.md](SECURITY.md). Exchanges follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

The code is under the MIT license, see [LICENSE](LICENSE). The third-party components shipped with the site (React, Motion, the Tabler icons, the Geist fonts) and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
