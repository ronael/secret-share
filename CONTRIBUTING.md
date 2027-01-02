# Contributing

English · [Français](CONTRIBUTING.fr.md)

Thank you for wanting to improve the project. Here is what to know for a change to be accepted without back-and-forth.

## Before you start

For a simple fix (a typo, a bug with the test that shows it), propose your change directly. For a new feature, or anything that touches the encryption, the link format or the protocol between the browser and the Worker, open an issue first: we discuss it before you spend time on it.

Issues and pull requests are welcome in English or French.

Never report a security vulnerability in a public issue. The steps are in [SECURITY.md](SECURITY.md).

## Set up your machine

You need Node 22.19, 24.2 or later (`.nvmrc` gives the CI's version), and pnpm through Corepack (`corepack enable`). The tests also use `jq`, which macOS already has; on Linux, install it with your package manager. On Windows, work in WSL: several of them run a shell. Since version 25, Node no longer ships Corepack: install it first with `npm install -g corepack`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

The site runs at <http://localhost:8787> and rebuilds on every change.

## What is checked

`pnpm check` must pass before any proposal: it runs the types, the linter (oxlint, with SonarQube's JavaScript rules, security included), the Node tests, the Worker tests in Cloudflare's runtime and the build, like the CI. The CI also runs `pnpm e2e`, which plays a secret's journey in Google Chrome: run it if you touch the interface. Every bug fixed comes with the test that would have caught it. The Worker tests run a second time on Node alone, because the service can also be installed without Cloudflare: if `src/worker` uses one more Cloudflare function, provide it in `src/server` too. That service ships as a Docker image: `pnpm image` builds it, compares what it contains with `dist/server` and starts it, like the CI. Run it, with Docker, if you touch the `Dockerfile` or what goes into it. A lint exception fits on one line, names its rule and says why after two dashes.

[THREAT-MODEL.md](THREAT-MODEL.md), in French, numbers what the service promises: a secret is given to one page only, a key never goes to the server, five wrong passphrases destroy the secret… Each promise names the code that keeps it, and `test/sabotages/` holds at least one fault that breaks it, written the way someone would justify it. `pnpm sabotage` introduces these faults one by one in a copy of the repository, and checks that a control refuses them all. The CI does it too. If you touch a promise, run the list of its part:

```bash
pnpm sabotage worker
```

A new or changed promise is written in that file, with its fault. If a fault no longer applies because the code moved, rewrite it; do not remove it.

`pnpm hooks` installs the git hooks, once per clone. Before a commit, they look for a forgotten secret and read the message; before a push, they review your commits and run `pnpm check`. `pnpm review` tells at any time what a person will have to review closely in your branch.

`test/worker/model.test.ts` draws sequences of actions at random, plays them on the Worker (several people opening at once, answering, taking back, during an outage or right at the deadline) and compares every reply with a model of the service, written in `test/worker/model/`. `pnpm check` always replays the same ones; a failure prints its seed, and the shortest sequence that causes it. To try many others, or to replay a single seed with `DRAWS=1`:

```bash
SEED=5000 DRAWS=2000 pnpm vitest run --config vitest.worker.config.ts test/worker/model.test.ts
```

If you change what the Worker replies, change the model too.

## Code rules

Every library shipped to the browser is code that sees secrets in clear text: do not add one without a solid reason, discussed in the issue. Shipped dependencies are pinned to an exact version, and Dependabot proposes their updates once a month.

The link format (`v1`) does not change in place: a link already sent must open until it expires. A new format becomes `v2`, and reading `v1` remains possible during the 7 days old links can still be used. The API does not change in place either: a page opened before an update keeps calling the old paths. Keep them just as long.

`test/node/architecture.test.ts` enforces the code's boundaries. If it refuses one of your imports, the code is in the wrong place: the README explains what goes where.

The Content Security Policy forbids HTML inserted from strings and inline styles: no `dangerouslySetInnerHTML`, no `setAttribute("style", …)`. React `style` properties remain possible, except in a page that can be read without JavaScript: there, they would end up in the HTML.

Everything that defines the application (name, languages, durations, limits, settings) comes from `projectConfig`, in `src/project/config/index.ts`, never from a value written out elsewhere. What is true of one site only (its name, its domain, who answers for it) sits beside it, in `instance.ts`. Others run the same code: a text about ours, its host or its checks only shows if the configuration says it is true.

Code comments and test names are in French for now. The scripts speak the system's language: each message goes through `say(fr, en)` from `scripts/language.mjs`, in both languages.

## The interface

The interface exists in English and French. Each feature keeps its texts in `messages/fr.ts` and `messages/en.ts`: a text added or changed in one language is added or changed in the other, in the same change. The design system holds no text; each screen passes it its own. The home page can also be read without JavaScript (`src/client/features/landing/components/PlainHome.tsx`): a text added to one is added to the other, and a test checks it.

Texts speak to someone who has never seen the code: short sentences, everyday words, no technical terms such as “fragment” or “token”. Put a non-breaking space (`\u00a0`) between a number and its unit, and in French also before « : ; ! ? ». A title that changes in place (the steps of the opening screen) stays within two lines on a computer, in both languages.

To correct the comparison with other services, change the answer in `src/project/comparison.ts`, in both languages, with the address where you read it. When you have looked without finding, the cell says “We didn't find…”, never “No”. The questions this service loses stay in.

Every component handles all its states: loading, disabled, error, visible keyboard focus, and reduced motion (`prefers-reduced-motion`). An interaction animation lasts less than 300 ms; what disappears fades out completely, without a cut.

Before proposing a visible change, try it in the browser, in both languages, in the light and dark themes, on a phone screen and on a computer screen.

## With a coding agent

You may use an agent. It finds its instructions in [AGENTS.md](AGENTS.md), written in French, and goes through the same checks as you. Read what it proposes before you send it: you are the one who signs it.

## Propose the change

A proposal covers a single topic. A commit message, in English or French, says in one sentence what the commit does (“Fix…”, “Add…”), then, in its body, why. A commit that removes a test or adds a dependency says so. A rule, a threshold or the CI changes in a proposal of its own: the CI reviews your commits with the rules of `main`, not with those you bring. In the description, say what changes for the person using the service, what it could harm, even for a tiny addition, and how you checked it.

By contributing, you agree that your contribution is published under the project's MIT license.
