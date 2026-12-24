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

You need Node 22.18 or later (`.nvmrc` gives the CI's version), and pnpm through Corepack (`corepack enable`), which picks the version pinned in `package.json`. Since version 25, Node no longer ships Corepack: install it first with `npm install -g corepack`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

The site opens at <http://localhost:8787>, with the creation form at the top of the home page. If you restrict creation (see [docs/deploy.md](docs/deploy.md)), it moves to <http://localhost:8787/new>; locally only, `.dev.vars` then lifts the Cloudflare Access check, and the Worker accepts that only for a localhost address.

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

[docs/deploy.md](docs/deploy.md) puts your copy online, under your name and at your address, on Cloudflare's free plan to start. Everything starts from your own machine, never from GitHub: stolen access to the repository is not enough to change the site. The same page covers the dashboard, later versions, and how to get this repository's fixes.

## Contributing

Issues and pull requests are welcome, in English or French. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to prepare a change and what the CI checks. A vulnerability is reported privately, never in a public issue: the steps are in [SECURITY.md](SECURITY.md). Exchanges follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

The code is under the MIT license, see [LICENSE](LICENSE). The third-party components shipped with the site (React, Motion, the Tabler icons, the Geist fonts) and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
