# Read Once Secret

English · [Français](README.fr.md)

Read Once Secret lets you send a password, some text or files through a link that opens only once. The content is encrypted in the sender's browser. The key is in the link, after the `#`, and browsers never send that part to the server. So the server only stores encrypted data that it can't read. It erases that data as soon as it has been read, or when it expires.

The service is live, free and needs no account: <https://readoncesecret.com>. To run it on your own computer, see [Try it locally](#try-it-locally). To run your own service, see [Host your own instance](#host-your-own-instance).

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/demo-en-still.webp">
  <img src="docs/images/demo-en.webp" width="838" alt="Someone types a password and copies its link. The recipient opens it on a phone, with nothing to install, and reads the password. When someone opens the link again later, there is nothing left to read.">
</picture>

The site is available in English and French. It opens in the browser's language, and a button at the top of the page lets you switch. The address `/fr` always opens in French.

## How the secret is protected

The browser generates a random 32-byte key and encrypts the content with AES-256-GCM. Every text is padded to 64 KiB, so a four-digit code and a full page have the same encrypted size; a file, or the ZIP archive that gathers several, is encrypted in 64 KiB records, name and size included. So the server doesn't know how long a text is, and only knows the size of a file to within 64 KiB. From the same key, the browser derives an opening token (HKDF-SHA-256). The server only keeps its hash, and only receives the token itself when the secret is opened. That lets it refuse to open the secret, but not decrypt it.

The server picks a secret's address at random, and the person who creates the secret can't choose it. So a used link can't be reused to deliver something else.

A photo is sent without the place, the date and the device noted in it. You can also add a watermark, for instance to say who the copy of an identity document is for. All of this happens in the browser, before the encryption.

You can add a passphrase, which is mixed into the key (PBKDF2-SHA-256, 600,000 iterations). Someone who only has the link then can't read the secret, and after 5 wrong attempts it is destroyed.

When someone follows a link, the page first asks the server whether the secret is still there. If it has been read or has expired, the page says so right away, without a click. If the connection drops during the opening, the same page can try again for 15 minutes, longer for a large file (27 minutes for 100 MB). On any other page, the secret has already been opened. The server erases the content as soon as the page confirms it has received it, or when that time runs out. An opened text hides as soon as the page is no longer on screen, and takes a click to show again.

You can copy the link, share it, or show it as a QR code to move from a computer to a phone. The QR code is computed in the page, with no outside library or service.

Whoever sends the secret also gets a status link. It says whether the secret has been opened, and can erase it before that, for example if it went to the wrong person. Since it doesn't contain the key, it can't be used to read the secret.

On the server side, everything runs on Cloudflare: a Worker, one Durable Object per secret, which counts attempts and erases the content at the right time, and R2 storage located in the European Union. [docs/security.md](docs/security.md) details what remains readable if part of the chain is compromised, the limits of the approach and what to check over time. [docs/format.md](docs/format.md) describes the links, the encryption and the API, for anyone who wants to write a compatible program without reading the code.

## Ask for a secret

On the page `/request`, you ask someone for a password instead of sending one. The page gives you two links. You send the first one. It lets someone answer once, and doesn't let them read the answer. You keep the second one, the private link, which opens the answer. If you're afraid of losing it, you can add a passkey or a passphrase to the request, then come back through the link you sent.

Whoever answers writes a text or picks files, with no account and nothing to set. Their answer is an ordinary secret, erased once read, or after 7 days. The link of that secret is encrypted in turn, for the person who asked (HPKE, RFC 9180). Neither the service nor someone who only has the request's link can read the answer.

The service knows neither who is asking nor who answers. [docs/security.md](docs/security.md#asking-for-a-secret) says what that changes, and how to keep a link replaced on the way from handing the answer to someone else. The page only exists when anyone can create secrets, since whoever answers creates one.

## From a terminal

`readonce` does the same as the site, without a browser. It encrypts and decrypts on your computer, with the same code, and a link created on one side opens on the other.

```bash
readonce send                              # asks for the text, without showing it
readonce send contract.pdf -e 1h -p        # sends a file, for one hour, with a passphrase
readonce open 'https://<domain>/#v1…'      # shows the text, or saves the file here
readonce request --wait -o key.txt         # asks someone for a secret, and writes their answer to that file
```

The result goes to standard output on its own, an exit code tells what happened, and a secret given as an argument is refused, because it would stay in the history. [src/cli/README.md](src/cli/README.md) lists every command, including the one that [gives a key to an AI agent](src/cli/README.md#give-a-key-to-an-agent) without pasting it into the conversation, and [docs/security.md](docs/security.md#from-a-terminal) says what differs from the page.

Install it with `npm install -g readonce`. It is a single JavaScript file, with no dependency, for Node 22.18 or later. To check first that it really comes from this repository, follow [docs/security.md](docs/security.md#from-a-terminal). You can also build it yourself: after `pnpm build`, run `node dist/cli/readonce.mjs`.

## Try it locally

You need Node 22.19, 24.2 or later (`.nvmrc` gives the CI's version), and pnpm through Corepack (`corepack enable`), which picks the version pinned in `package.json`. Since version 25, Node no longer ships Corepack: install it first with `npm install -g corepack`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

The site opens at <http://localhost:8787>, with the creation form at the top of the home page. If you restrict creation (see [docs/deploy.md](docs/deploy.md)), it moves to <http://localhost:8787/new>; locally only, `.dev.vars` then lifts the Cloudflare Access check, and the Worker accepts that only for a localhost address.

`pnpm dev:dashboard` also opens the private dashboard of whoever runs the service, at <http://localhost:8788>. To see it filled without waiting for real figures, <http://localhost:8788/example> shows invented ones; the end of the address picks the situation (`#alerte`, `#nouveau`, `#panne`…). The real one asks for a passkey, even locally: the terminal prints the link that creates a test one.

## Verify

`pnpm check` runs the checks the CI makes on every commit, except the trip through Chrome (`pnpm e2e`, below): the types, the linter, the tests of the encryption and of the creation and opening flows under Node, the Worker tests in Cloudflare's runtime, and the build.

One of these tests invents its cases. Sequences of actions drawn at random, several at the same time, during a storage outage or right at the deadline, are played on the real Worker and compared with a model of the service (`test/worker/model/`): a secret is only ever given to one page, and none of its content is left after its end. [CONTRIBUTING.md](CONTRIBUTING.md#what-is-checked) says how to play thousands of others.

The build is reproducible: from the same commit, anyone gets exactly the same bytes. The footer shows that commit; so start from a clone of the repository, not from a ZIP archive, which does not know it. `dist/manifest.json` lists the hash of every file served, the CI publishes its own on every commit, and `pnpm live-check https://<domain>` compares a live site with your build in Google Chrome, file by file, security headers included, then creates two test secrets there, a text and a file, opens them and checks that they no longer open. `pnpm e2e` runs the same check on a local Worker; the CI runs it on every commit. This check catches a mistake or a crude change, but a careful attacker can get past it. [docs/security.md](docs/security.md#the-limits) explains why. To check what your own browser received, on an ordinary visit, `pnpm live-check --har export.har` compares the Network tab's HAR export with the build, offline; [docs/security.md](docs/security.md#check-your-own-visit) explains how to make the export.

`pnpm e2e` also passes texts and files between the command line tool and the site, both ways, dropped connections included. `dist/cli-manifest.json` gives the hash of that tool's files, apart from the site's.

To verify the live version, build the latest deployment, not `main`, which may have moved on since. Every deployment leaves a `deploy-…` tag, created once the live site is checked, and its run of the “Deploy” workflow, in the Actions tab, says who approved it. To compare the site with the latest deployment:

```bash
tag=$(git describe --tags --match 'deploy-*' --abbrev=0)
git checkout "$tag" && pnpm install --frozen-lockfile && pnpm live-check https://<domain>
```

If you only want to check the code, you don't need to build it. GitHub signs the hash of every file the CI builds from `main`, and the page gives those of its script and stylesheet. Save the page from the Network tab, then, with GitHub's command line, version 2.102.0 or newer, and any account:

```bash
gh attestation verify index.html --repo ronael/secret-share --source-ref refs/heads/main
```

[docs/security.md](docs/security.md#check-your-own-visit) says what this proves, and what it does not.

## How the code is organized

The encryption is in `src/crypto` (WebCrypto only, no dependency), the shared protocol in `src/shared`, the Worker and the Durable Objects in `src/worker`.

The interface, in `src/client`, is written in React, with Motion for animation and Tailwind CSS for styling. The design system is in `src/client/design-system`; each screen (`landing`, `create`, `open`, `follow`, `ask`, `answer`) is a feature with its HTTP adapter, its use cases, its state and its components. Only `src/client/main.tsx` assembles them.

The dashboard, in `src/dashboard`, is another page and another Worker, built separately into `dist/dashboard`. It follows the same rules and reuses the site's parts, never its screens. It talks to the service only through `src/worker/operations.ts`.

The command line tool, in `src/cli`, reuses the site's encryption, protocol and use cases as they are: create, open, follow, request, answer. It gives them adapters made for Node, a terminal, a disk and the network, which only `src/cli/main.ts` assembles. A command is one file in `src/cli/commands`. `scripts/build-cli.mjs` turns it into an npm package in `dist/cli`, and nothing else in the repository depends on it.

The host without Cloudflare, in `src/server`, gives the same Worker what Cloudflare provides: its objects, its storage and the site's files, with Node, SQLite and a folder. `scripts/build-server.mjs` puts them together in `dist/server`, and nothing else in the repository depends on it.

Each feature keeps its texts in `messages/en.ts` and `messages/fr.ts`, side by side. The French file is the reference: the types reject an English dictionary that lacks a text. `src/client/i18n` picks the language, writes sizes, dates and durations the local way, and remembers, on the device, the language chosen with the button.

`test/node/architecture.test.ts` enforces these boundaries: a feature does not import another, only adapters talk to the network, no HTML is inserted from strings, randomness and encryption go through WebCrypto. The Content Security Policy forbids any script or style from elsewhere.

The public pages can also be read without JavaScript: a search engine, an assistant or a text browser finds the same texts there, at one address per language. The build writes them as HTML (`src/client/plain.tsx`). The ones to read (the comparison, the guides, the legal notice) have no script at all. The home page and the request page do, and the style sheet hides their text as long as it can start, because a secret's link opens at the same address as the home page. To add a page, write its address, title and summary in `projectConfig.pages`, its component in a feature, and the line that ties them together in `src/client/app/text-pages.tsx`: the build, the sitemap and `pnpm live-check` pick it up on their own.

The comparison with other services, at `/compare` and `/fr/comparaison`, keeps its answers apart, in `src/project/comparison.ts`: one per service and question, in both languages, with the address where it was read. The pages repeat none of them, and a test refuses an answer without a source.

Everything that defines the application (name, languages, durations, limits, encryption settings) lives in `src/project/config`. `instance.ts` says what sets one site apart from another (its name, its address, who answers for it), `index.ts` everything else. A test checks that the domains there match those in `wrangler.jsonc` and `wrangler.dashboard.jsonc`.

## Host your own instance

Your copy carries your name and your address. There are two ways to install it.

On a machine of yours, with Docker and no account anywhere: one file with four settings, then one command, the same one later to update. [docs/self-hosting.md](docs/self-hosting.md) gives it, and lets you try it on your computer first.

On Cloudflare, with its free plan to start: [docs/deploy.md](docs/deploy.md). The deployment runs on GitHub, once you have approved it, from your phone if you like. The same page covers the dashboard, later versions, and how to get this repository's fixes.

## Contributing

Issues and pull requests are welcome, in English or French. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to prepare a change and what the CI checks. Report a vulnerability privately, not in a public issue. The steps are in [SECURITY.md](SECURITY.md). Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md). If you find the service useful, you can also [buy a coffee](https://buymeacoffee.com/ronael) for the person who runs it.

## License

The code is under the MIT license, see [LICENSE](LICENSE): you may install it, change it and redistribute it, in a company too. The name “Read Once Secret” and its logo, the locked eye, remain those of the official site, so that nobody takes a copy for it.

The third-party components shipped with the site (React, Motion, the Tabler icons, the Geist fonts) and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
