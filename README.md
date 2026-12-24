# Read Once Secret

English · [Français](README.fr.md)

Send a password, a piece of text or files through a link that opens only once. The content is encrypted in the sender's browser, and the key travels in the link, after the `#`: browsers never send that part to the server. The server keeps only ciphertext, erases it as soon as it has been read, or when it expires, and cannot decrypt anything: stolen, its storage yields only noise.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.webp">
  <img src="docs/images/home-light.webp" alt="The home page: “One link, one read. The server reads nothing.” Next to it, the form that encrypts the secret in the browser before creating its link.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/envelope-dark.webp">
  <img src="docs/images/envelope-light.webp" alt="What the recipient sees: “A secret awaits you. It's erased once read.” A sealed envelope, the expiry time and the “Open the secret” button.">
</picture>

The site speaks English and French: it opens in the browser's language, and a button at the top of the page switches to the other one. The address `/fr` always opens in French.

## How the secret is protected

The browser draws a random 32-byte key and encrypts the content with AES-256-GCM. Every text is padded to 64 KiB, so a four-digit code and a full page have the same encrypted size; a file, or the ZIP archive that gathers several, is encrypted in 64 KiB records, name and size included. The server therefore learns nothing about the length of a text, and the size of a file only to within 64 KiB. From the same key, the browser derives an opening token (HKDF-SHA-256). The server keeps only its hash and receives the token itself only at opening: enough to refuse it, never enough to decrypt.

A secret's address is drawn at random by the server. Nobody chooses it, not even the person who creates the secret: a link that has been used can never be used again to deliver something else.

An optional passphrase is mixed into the key (PBKDF2-SHA-256, 600,000 iterations). After 5 wrong attempts the secret is destroyed: an intercepted link is no longer enough.

Before opening, the page only asks whether the secret is still waiting. A link already read or expired says so right away, with the reason, before anyone has to click. If the connection drops during the opening, the same page can try again for 15 minutes, longer for a large file (27 minutes for 100 MB); for any other, the secret has already been opened. The server erases the content as soon as the page confirms it has received it, or when that time runs out. An opened text hides as soon as you switch to another tab or app, and takes a click to show again.

The link can be copied, shared, or shown as a QR code, to go from a computer to a phone without a chat app. The code is computed in the page: no library and no service sees the link.

The sender keeps a second link, for status. It says whether the secret is still waiting or has been opened, and can erase it as long as nobody has read it, after sending it to the wrong person for example. It does not contain the key: it can neither open nor read the secret.

On the server side, everything runs on Cloudflare: a Worker, one Durable Object per secret, which counts attempts and erases the content at the right time, and R2 storage located in the European Union. [docs/security.md](docs/security.md) details what remains readable if part of the chain is compromised, the limits of the approach and what to check over time. [docs/format.md](docs/format.md) describes the links, the encryption and the API: enough to write a program that opens or creates the same secrets, without reading the code.

## Ask for a secret

The page `/request` works the other way round: you ask for a password, instead of sending one. It gives two links. One is to be sent: it lets someone answer, only once, but not read the answer. The other is to be kept: it opens the answer. A passkey or a passphrase can take the place of that second link: you then open the one you sent again.

Whoever answers writes a text or picks files, with no account and nothing to set. Their answer is an ordinary secret, erased once read, or after 7 days. The link of that secret is encrypted in turn, for the person who asked (HPKE, RFC 9180): the service cannot read the answer, and neither can someone who sees the link of the request go by.

The service knows neither who is asking nor who answers. [docs/security.md](docs/security.md#asking-for-a-secret) says what that changes, and how to keep a link replaced on the way from handing the answer to someone else. The page exists only when creation is open to everyone, since answering means creating a secret.

## From a terminal

`readonce` does the same as the site, without a browser. It encrypts and decrypts on your computer, with the same code, and a link created on one side opens on the other.

```bash
readonce send                              # asks for the text, without showing it
readonce send contract.pdf -e 1h -p        # sends a file, for one hour, with a passphrase
readonce open 'https://<domain>/#v1…'      # shows the text, or saves the file here
readonce request --wait -o key.txt         # asks someone for a secret, and writes their answer to that file
```

The result goes to standard output on its own, an exit code tells what happened, and a secret given as an argument is refused, because it would stay in the history. [src/cli/README.md](src/cli/README.md) lists every command, including the one that [gives a key to an AI agent](src/cli/README.md#give-a-key-to-an-agent) without pasting it into the conversation, and [docs/security.md](docs/security.md#from-a-terminal) says what differs from the page.

It is a single JavaScript file, with no dependency, for Node 22.18 or later. It is not on npm yet: after `pnpm build`, run `node dist/cli/readonce.mjs`.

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

One of these tests invents its cases. Sequences of actions drawn at random, several at the same time, during a storage outage or right at the deadline, are played on the real Worker and compared with a model of the service (`test/worker/model/`): a secret is only ever given to one page, and none of its content is left after its end. [CONTRIBUTING.md](CONTRIBUTING.md#what-is-checked) says how to play thousands of others.

The build is reproducible: from the same commit, anyone gets exactly the same bytes. The footer shows that commit; so start from a clone of the repository, not from a ZIP archive, which does not know it. `dist/manifest.json` lists the hash of every file served, the CI publishes its own on every commit, and `pnpm live-check https://<domain>` compares a live site with your build in Google Chrome, file by file, security headers included, then creates two test secrets there, a text and a file, opens them and checks that they no longer open. `pnpm e2e` runs the same check on a local Worker; the CI runs it on every commit. This check sees a mistake or a crude change, not a careful attacker: [docs/security.md](docs/security.md#the-limits) explains why. To check what your own browser received, on a visit nothing tells apart from any other, `pnpm live-check --har export.har` compares the Network tab's HAR export with the build, offline; [docs/security.md](docs/security.md#check-your-own-visit) explains how to make the export.

`pnpm e2e` also passes texts and files between the command line tool and the site, both ways, dropped connections included. `dist/cli-manifest.json` gives the hash of that tool's files, apart from the site's.

To verify the live version, build the latest deployment, not `main`, which may have moved on since. Every deployment carries a signed `deploy-…` tag; the public key that verifies it is in `.github/deploy-key.asc`:

```bash
tag=$(git describe --tags --match 'deploy-*' --abbrev=0)
gpg --import .github/deploy-key.asc && git verify-tag "$tag"
git checkout "$tag" && pnpm install --frozen-lockfile && pnpm live-check https://<domain>
```

For the code alone, there is no need to build: GitHub signs the hash of every file the CI builds from `main`, and the page gives those of its script and stylesheet. Save the page from the Network tab, then, with GitHub's command line and any account:

```bash
gh attestation verify index.html --repo ronael/secret-share --source-ref refs/heads/main
```

[docs/security.md](docs/security.md#check-your-own-visit) says what this proves, and what it does not.

## How the code is organized

The encryption is in `src/crypto` (WebCrypto only, no dependency), the shared protocol in `src/shared`, the Worker and the Durable Objects in `src/worker`.

The interface, in `src/client`, is written in React, with Motion for animation and Tailwind CSS for styling. The design system is in `src/client/design-system`; each screen (`landing`, `create`, `open`, `follow`, `ask`, `answer`) is a feature with its HTTP adapter, its use cases, its state and its components. Only `src/client/main.tsx` assembles them.

The dashboard, in `src/dashboard`, is another page and another Worker, built separately into `dist/dashboard`. It follows the same rules and reuses the site's parts, never its screens. It talks to the service only through `src/worker/operations.ts`.

The command line tool, in `src/cli`, reuses the site's encryption, protocol and use cases as they are: create, open, follow, request, answer. It gives them adapters made for Node, a terminal, a disk and the network, which only `src/cli/main.ts` assembles. A command is one file in `src/cli/commands`. `scripts/build-cli.mjs` turns it into an npm package in `dist/cli`, and nothing else in the repository depends on it.

Each feature keeps its texts in `messages/en.ts` and `messages/fr.ts`, side by side. The French file is the reference: the types reject an English dictionary that lacks a text. `src/client/i18n` picks the language, writes sizes, dates and durations the local way, and remembers, on the device, the language chosen with the button.

`test/node/architecture.test.ts` enforces these boundaries: a feature does not import another, only adapters talk to the network, no HTML is inserted from strings, randomness and encryption go through WebCrypto. The Content Security Policy forbids any script or style from elsewhere.

The public pages, the home page, the request page, the comparison and the legal notice, can also be read without JavaScript: a search engine, an assistant or a text browser finds the same texts there, at one address per language. The build writes them as HTML (`src/client/plain.tsx`), and the style sheet hides them as long as the script can start, because a secret's link opens at the same address as the home page. To add a page, write its address, title and summary in `projectConfig.pages`, its component in a feature, and the line that ties them together in `src/client/app/text-pages.tsx`: the build, the sitemap and `pnpm live-check` pick it up on their own.

The comparison with other services, at `/compare` and `/fr/comparaison`, keeps its answers apart, in `src/project/comparison.ts`: one per service and question, in both languages, with the address where it was read. The pages repeat none of them, and a test refuses an answer without a source.

Everything that defines the application (name, languages, durations, limits, encryption settings) lives in `src/project/config/index.ts`. A test checks that the domains there match those in `wrangler.jsonc` and `wrangler.dashboard.jsonc`.

## Host your own instance

Deployment starts from your own machine, and its script speaks your system's language, English or French. No secret is in the repository: the Cloudflare token lives in the macOS keychain. On another platform, adapt `cloudflareEnv` in `scripts/cloudflare.mjs` to your secret manager.

1. Create a Cloudflare account dedicated to the service, with an email address used only for it, a passkey and two-factor authentication. The free plan is enough to start: [docs/security.md](docs/security.md#open-to-everyone) says what it allows.
2. Buy the domain in that account, or add its zone. In the zone's settings, turn off everything that rewrites pages or adds something to them: Email Address Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Web Analytics, Zaraz, Bot Fight Mode, Speed Brain, and Network Error Logging, which makes the visitors' browser send reports to Cloudflare. The integrity check would fail otherwise, and that is on purpose. Turn on Always Use HTTPS: Cloudflare serves the page without going through the Worker, and this option is what redirects it when it is requested in plain HTTP. Require at least TLS 1.2, turn on DNSSEC and, since the domain sends no email, publish a DMARC policy of `p=reject`: nobody will be able to write in its name. So that `www.<domain>` leads to the site, add a proxied `www` DNS record (an AAAA to `100::` is enough) and a 301 redirect rule to `https://<domain>` (template “Redirect from WWW to root”). Finally, turn on Certificate Transparency Monitoring: Cloudflare then warns you of every certificate issued for the domain, and a fake certificate would allow a perfect copy of the site.
3. Choose who can create secrets, with `projectConfig.creation` in `src/project/config/index.ts`.
   - `"public"`, the shipped setting: anyone, from the home page, at most 10 secrets or secret requests per minute per IP address, and 3,000 per day for the whole service, including 20 GB of files; as that ceiling gets closer, each connection only gets a share of it. The numbers are set in `limits.creationsPerMinute` (and `ratelimits` in `wrangler.jsonc`; a test checks that they agree), in `limits.daily` and in `limits.lineShares`. You then need an address for reporting an abusive link, in `contact.abuse`: Cloudflare Email Routing can forward `abuse@<domain>` to your inbox, and `pnpm neutralize` erases a reported secret without opening it; a secret request is erased from the dashboard. The legal notice, at `/legal` and `/fr/mentions-legales`, says who publishes and hosts the site, what is forbidden and what is kept: the shipped text is that of a private individual who stays anonymous, hosted by Cloudflare. Adapt it to your case, in `projectConfig.legal` and `src/client/features/legal/messages`. The comparison with other services, for its part, is about readoncesecret.com: remove it by setting `projectConfig.comparison` to `false`. First read what this commits you to, in [docs/security.md](docs/security.md#open-to-everyone).
   - `"private"`: only the people Cloudflare Access lets in, on `/new`; the home page then offers a demo that sends nothing. In Zero Trust, create the team, then a “Self-hosted” application on the paths `<domain>/new` and `<domain>/api/new`, with a rule that admits only the people allowed to create secrets. Note the “Application Audience (AUD) Tag”. The Worker checks the Access token itself: a configuration mistake blocks creation, it does not open it.
4. Create an API token from the “Edit Cloudflare Workers” template, limited to the account and to the domain's zone, with an expiry date. Store it in the keychain (the command asks for the value without showing it):

   ```bash
   security add-generic-password -a "$USER" -s secret-share-deploy -w
   ```

5. Create the storage in the European Union:

   ```bash
   CLOUDFLARE_API_TOKEN="$(security find-generic-password -s secret-share-deploy -w)" pnpm exec wrangler r2 bucket create secret-share-blobs --jurisdiction eu
   ```

   Every deployment applies the rule in `r2-lifecycle.json` to it: the storage itself deletes anything older than 8 days. It is only a safety net, since the Worker erases each secret much earlier.

6. Fork this repository on GitHub. On a fork, GitHub leaves workflows off: open the Actions tab and enable them, otherwise neither the CI nor the daily check runs. The CI then runs on every commit to `main`.
7. Fill in the values the deployment script asks for: `account_id`, the domain (in `wrangler.jsonc` and in `projectConfig.domain`), `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in `wrangler.jsonc` if creation is restricted, then, in `src/project/config/index.ts`, `deployConfig.githubRepo`, `deployConfig.signingKeyFingerprint` (the signing key's fingerprint, see below) and `projectConfig.sourceUrl`.

   The daily check verifies deployment signatures with the repository's public key. Create a key used only for deployments, with no name or address: its fingerprint is public, and it leads to none of your identities. gpg asks for a passphrase; keep it in your password manager.

   ```bash
   gpg --quick-generate-key "secret-share deploy" ed25519 sign 2y
   ```

   Put its fingerprint in `deployConfig.signingKeyFingerprint` and in `SIGNING_KEY` in `.github/workflows/integrity.yml` (a test checks that they agree), then export its public key:

   ```bash
   gpg --armor --export-options export-minimal --export-filter "keep-uid=uid = secret-share deploy" --export <fingerprint> > .github/deploy-key.asc
   ```

   Before it expires, extend it (`gpg --quick-set-expire <fingerprint> 2y`) and export it again. Commit, push, wait for a green CI.
8. Run the dry run, then the deployment:

   ```bash
   pnpm deploy:dry-run
   ```

   ```bash
   pnpm deploy:prod
   ```

   The first time, the script also asks for a `workers.dev` name, which is public: Cloudflare requires one from every account before any upload, even if the site never uses it. Wait for the end before opening the site: looked up too early, a brand-new address stays unreachable from your network for half an hour.

9. The site answers only over HTTPS and asks browsers never to call it any other way. To make that true from the very first visit, submit the domain to <https://hstspreload.org>. Do it only if all its subdomains will stay on HTTPS: getting out takes months.
10. On launch day, set `projectConfig.preview.indexed` to `true`: the pages stop asking search engines to ignore them, and the build gives them the list, in `sitemap.xml`. The title, the description and the image, one per language, that a messaging app shows when a link is pasted come from the same config; after changing that title or the site's colours, redraw the images with `pnpm preview-image`.

If Cloudflare refuses the European jurisdiction for Durable Objects on your plan, set `DO_JURISDICTION` to `none` in `wrangler.jsonc` and adapt the configuration test. The R2 storage stays in the European Union; the Durable Objects, which hold only hashes, dates and, for a secret request, its encrypted keys and answer, are then no longer kept there.

### The dashboard

`https://dashboard.<domain>` first says, in one sentence, whether anything needs your attention: the site no longer answers, visitors run into errors, the daily check failed or stopped, the daily limit is close, usage is out of the ordinary. It then shows the usage of the last thirty days, in numbers only, and erases a reported link without opening it. Its page asks GitHub without an account, which requires a public repository.

It opens with a passkey and nothing else: no password, no email, no account to create. You create it once, and your password manager or your device keeps it.

1. In `wrangler.dashboard.jsonc`, fill in `account_id` and the address, the same as `dashboardConfig.domain` in `src/project/config/index.ts`.
2. Commit, push, wait for a green CI, then run `pnpm deploy:prod`: the dashboard goes last, once the site is live and checked.
3. The first time, the script then prints a link. Open it in the browser where you want to create the passkey: it works once, within the hour.

If you lose the passkey, or want to change it, `pnpm passkey` gives a new link, using the Cloudflare token in the keychain. The new one replaces the old one and closes the open sessions.

### Later versions

Commit, push to `main`, wait for a green CI, then run `pnpm deploy:prod`. The script refuses if the tree is not clean or if `main` is not up to date with GitHub. It shows the commits since the last deployment, whose signature it verifies, and waits for you to type “yes”. Only then does it run the tests, refuse if the CI is not green or if your built files differ from the CI's, sign a `deploy-…` tag with your GPG key, deploy, check the live site and push the tag. If it stops along the way after signing, run the same command again: it resumes that deployment, without asking you to review or sign it again.

The script itself comes from the repository. If someone else may have pushed code to it, look at what is coming before you pull it: `git fetch`, then `git diff HEAD origin/main`.

Every day, `.github/workflows/integrity.yml` verifies the signature of the latest deployment, rebuilds it, compares it with the live site and tries two test secrets there. If anything fails, GitHub warns you by email.

### Publishing the command line tool

Deploying does not touch it: `pnpm build` prepares the package in `dist/cli`, and only you publish it. Raise `cliConfig.version` in `src/project/config/index.ts`, push to `main`, wait for a green CI, then, from a clean clone of that commit:

```bash
pnpm build && npm publish ./dist/cli
```

The `./` matters: without it, npm would look for a GitHub repository named `dist/cli`.

The first time, also add `npm install -g readonce` to the tool's two READMEs. The command is not there yet: as long as the name is not yours, someone else could take it, and it would install their package.

## Contributing

Issues and pull requests are welcome, in English or French. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to prepare a change and what the CI checks. A vulnerability is reported privately, never in a public issue: the steps are in [SECURITY.md](SECURITY.md). Exchanges follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

The code is under the MIT license, see [LICENSE](LICENSE). The third-party components shipped with the site (React, Motion, the Tabler icons, the Geist fonts) and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
