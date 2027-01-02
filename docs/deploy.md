# Put your own copy online

English · [Français](deploy.fr.md)

This page puts your copy on Cloudflare. To install it on a machine of yours, with Docker, see [self-hosting.md](self-hosting.md).

The deployment runs on GitHub, once you have approved it, from your phone if you like. There is no secret in the repository: the Cloudflare token is kept in its settings, on GitHub, which gives it only to what you have approved. The scripts use your system's language, English or French.

You need a GitHub account, a domain name and, on your computer, Node and pnpm (see [“Try it locally”](../README.md#try-it-locally)), Google Chrome and GitHub's command line, signed in (`gh auth login`).

## The first time

1. Create a Cloudflare account dedicated to the service, with an email address used only for it, a passkey and two-factor authentication. The free plan is enough to start: [security.md](security.md#open-to-everyone) says what it allows.
2. Buy the domain in that account, or add its zone. In the zone's settings, turn off everything that rewrites pages or adds something to them: Email Address Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Web Analytics, Zaraz, Bot Fight Mode, Speed Brain, and Network Error Logging, which makes the visitors' browser send reports to Cloudflare. The integrity check would fail otherwise, and that is on purpose. Turn on Always Use HTTPS: Cloudflare serves the page without going through the Worker, and this option is what redirects it when it is requested in plain HTTP. Require at least TLS 1.2, turn on DNSSEC and, since the domain sends no email, publish a DMARC policy of `p=reject`: nobody will be able to write in its name. So that `www.<domain>` leads to the site, add a proxied `www` DNS record (an AAAA to `100::` is enough) and a 301 redirect rule to `https://<domain>` (template “Redirect from WWW to root”). Finally, turn on Certificate Transparency Monitoring: Cloudflare then warns you of every certificate issued for the domain, and a fake certificate would allow a perfect copy of the site.

   Also create the rate limiting rule that the free plan allows (Security rules, “Rate limiting rules”), only for the addresses that wake a Worker:

   ```text
   starts_with(http.request.uri.path, "/api/") or http.request.uri.path in {"/" "/new" "/404" "/404.html"}
   ```

   Above 50 requests in 10 seconds from the same IP address, have it block that address for 10 seconds. Nobody goes that fast, even to send 100 MB. Without it, a script uses up in a quarter of an hour the day's 100,000 requests, which the site and the dashboard share. The free plan does not tell subdomains apart: `/` is there for the dashboard's page.

   A subdomain of one you already own works too. But these settings apply to the whole domain: check first what lives there, its email above all.
3. Fork this repository on GitHub, leaving “Copy the `main` branch only” ticked. In the Actions tab, enable the workflows, which GitHub leaves off on a fork: the CI then runs on every commit to `main`. Clone your fork, then run `pnpm install`. The original's `deploy-…` tags record its deployments, not yours, and yours would stop at them: if your fork has them anyway, `git push --delete origin $(git tag --list 'deploy-*')` removes them.
4. Choose who can create secrets, with `creation` in `src/project/config/instance.ts`, the file for everything that sets one site apart from another.
   - `"public"`, the shipped setting: anyone, from the home page, at most 10 secrets or secret requests per minute per IP address, and 3,000 per day for the whole service, including 20 GB of files; as that ceiling gets closer, each connection only gets a share of it. The numbers are set in `limits.creationsPerMinute` (and `ratelimits` in `wrangler.jsonc`; a test checks that they agree), in `daily` and in `limits.lineShares`; a test refuses a daily limit too high for the free plan. With the paid plan, also raise `callsPerDay`, the number of requests per day: creation closes at 90% of that number. Open to everyone, it requires an address for reporting an abusive link, in `contact`: Cloudflare Email Routing can forward `abuse@<domain>` to your inbox, and `pnpm neutralize` erases a reported secret without opening it; a secret request is erased from the dashboard. First read what this commits you to, in [security.md](security.md#open-to-everyone).
   - `"private"`: only the people Cloudflare Access lets in, on `/new`; the home page then offers a demo that sends nothing. In Zero Trust, create the team: even for the free plan, for 50 people, Cloudflare asks for a payment method, and charges nothing. Then create a “Self-hosted” application on the paths `<domain>/new` and `<domain>/api/new`, with a rule that admits only the people allowed to create secrets. Note the “Application Audience (AUD) Tag”. The Worker checks the Access token itself: if a setting is wrong, creation stays closed. The check of the live site, which has no account, then creates no secret: it only makes sure that `/new` does not open to everyone.
5. Replace the original instance's values with yours. A value you forget stays the author's: your files, your visitors, your reports or the coffees people buy you would go to them.

   | File | What you put there |
   | --- | --- |
   | `src/project/config/instance.ts` | `name`, `domain`, `sourceUrl`, `supportUrl` (the page where people can buy you a coffee, or `null`), `contact` and `operator`, who answers for the site (`null`: a private individual who stays anonymous); `logo` to `"padlock"`, because the locked eye belongs to the original; `comparison` and `guides` to `false`, because those pages are about the original and its author. The rest is described there, `legalUrl` and `free` included |
   | `src/project/config/index.ts` | `dashboardConfig.domain`, `deployConfig.githubRepo` and `deployConfig.image`, set to `null` if nobody else will install your version (see [“The Docker image”](#the-docker-image)) |
   | `compose.yaml` | the same address as `deployConfig.image`, in place of ours; without an image of your own, write `build: .` in place of the `image:` line of the `site` service, which will then be built on the spot |
   | `wrangler.jsonc` | `account_id` (in the Cloudflare dashboard, Workers & Pages, “Account Details”), the domain in `routes` and, if creation is restricted, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` |
   | `wrangler.dashboard.jsonc` | the same `account_id`, and the dashboard's address in `routes` |
   | `.github/ISSUE_TEMPLATE/config.yml` | the address for reporting a vulnerability in your repository; enable “Private vulnerability reporting” there |
   | `.github/FUNDING.yml` | the same page as `supportUrl`, or delete this file |
   | `CODE_OF_CONDUCT.md`, `CODE_OF_CONDUCT.fr.md` | the same address as `contact` |
   | `README.md`, `docs/security.md`, `docs/self-hosting.md` and their French versions | your name, your screenshots, your link to buy a coffee, your repository in the addresses and commands, and your Docker image in place of ours |

   In a private repository, which step 6 limits to GitHub Enterprise, `sourceUrl` is `null` and `checked` is `false`: otherwise, your pages would point to checks nobody can read. If creation is restricted, `contact` can be `null` too. Leave the `secret-share` names alone: visitors never see them, and the encryption uses that word. Keep `LICENSE` as it is too: the MIT license asks for its copyright line to stay.

   The repository ships visible to search engines: until launch, set `indexed` to `false`, in `instance.ts` too. Then run `pnpm preview-image`, which redraws, with your name, the image a messaging app shows when a link is pasted.
6. In your repository's settings, on GitHub, open “Environments” and create the `production` environment. It is what makes a deployment wait for your approval.
   - Tick “Required reviewers” and add your account. In a private repository, GitHub offers it only with GitHub Enterprise.
   - Leave “Prevent self-review” unticked: otherwise, you could not approve what you start yourself.
   - Untick “Allow administrators to bypass configured protection rules”.
   - Under “Deployment branches and tags”, allow only the `main` branch.

   Also create the repository's three rules, written in `.github/rulesets`: `main` then moves only through a pull request whose checks are all green, for you as for anyone else; nobody creates a `MAIN` or `Main` branch, which GitHub would take for `main` in the conditions of the workflows; and nobody moves or deletes a `deploy-…` tag.

   ```bash
   for rules in main main-lookalikes deploy-tags; do gh api "repos/<you>/<repository>/rulesets" --input ".github/rulesets/$rules.json"; done
   ```

   Then create a Cloudflare API token from the “Edit Cloudflare Workers” template, limited to the account and to the domain's zone, with an expiry date. Paste it straight into this environment's secrets, named `CLOUDFLARE_API_TOKEN`, and keep it nowhere else. Whoever controls your GitHub account can approve a deployment in your place: protect it with a passkey too.
7. Activate R2 in the Cloudflare dashboard: it goes through a checkout, once, and the first 10 gigabytes are free. Then create the storage there, a bucket named `secret-share-blobs`, as in `wrangler.jsonc`, with the “European Union (EU)” jurisdiction. Every deployment applies the rule in `r2-lifecycle.json` to it: the storage itself deletes anything older than 8 days. It is only a safety net, since the Worker erases each secret much earlier.
8. Commit to a branch, push it, open a pull request, then merge it once the CI is green.
9. Run the dry run. It reads your settings, your repository and the CI, and names the original's values left in the settings, in `compose.yaml`, in `.github` or in the code of conduct. It tries neither the `production` environment nor your Cloudflare account: if one of them then stops the deployment, nothing is online yet, so fix it and run the same command again.

   ```bash
   pnpm deploy:dry-run
   ```

   Then the deployment:

   ```bash
   pnpm deploy:prod
   ```

   The script starts the “Deploy” workflow on GitHub and gives the address of its page, which shows what is about to go out. GitHub first builds the files, for a minute or two, then asks for your approval. Give it with “Review deployments”, then “Approve and deploy”. Wait for the end before opening the site, because a brand-new address that is looked up too early stays unreachable from your network for half an hour.

   The first time, the deployment also reserves a `workers.dev` name, taken from your domain and public. Cloudflare requires one from every account before any upload, even if the site never uses it.
10. The dashboard goes last, once the site is live and checked. Then create the passkey that opens it:

    ```bash
    pnpm passkey
    ```

    The command shows a setting, a long string of letters and digits, and the title of the “Passkey link” workflow, on GitHub, must carry the same one. If it does not, reject it: that link would come from someone else, and would open the dashboard to them. If they are identical, approve right away: the link then shows in your terminal, and works once, within the hour after the command. Open it in the browser where you want to create the passkey.
11. Enable the scheduled checks, each on its own page in the Actions tab, because GitHub turns them off separately on a fork: “Live site integrity”, “Repository protections” and “Sabotage”. Before the deployment, the first one would fail every day.
12. The site answers only over HTTPS and asks browsers never to call it any other way. To make that true from the very first visit, submit the domain to <https://hstspreload.org>. Do it only if all its subdomains will stay on HTTPS: getting out takes months.
13. On launch day, set `indexed` back to `true`: the pages stop asking search engines to ignore them, and the build gives them the list, in `sitemap.xml`. The title, the description and the image, one per language, that a messaging app shows when a link is pasted come from the same config; after changing that title or the site's colors, redraw the images with `pnpm preview-image`.

If Cloudflare refuses the European jurisdiction for Durable Objects on your plan, set `DO_JURISDICTION` to `none` in `wrangler.jsonc` and adapt the configuration test. The R2 storage stays in the European Union; the Durable Objects, which hold only hashes, dates and, for a secret request, its encrypted keys and answer, are then no longer kept there.

## The dashboard

Every deployment of the site also carries a private dashboard, at `https://dashboard.<domain>`. It first says, in one sentence, whether anything needs your attention: the site no longer answers, visitors run into errors, the daily check failed or stopped, the daily limit is close, usage is out of the ordinary. It then shows how much of the daily limits is already used, including the requests Cloudflare allows, and the usage of the last thirty days, in numbers only, says which countries secrets come from, and sets apart those the daily check creates. Your own tries, however, count with the visitors: the site does not recognize you. It does not count visits: they are at Cloudflare, and it gives the link. It also erases a reported link, without opening it. Its page queries GitHub without an account, which requires a public repository.

It opens with the passkey. There is no password and no account to create. You create it once, and your password manager or your device keeps it. If you lose it, or want to change it, `pnpm passkey` gives a new link, to approve like the first one. The new passkey replaces the old one and closes the open sessions. Only the dashboard receives the link's code: GitHub, whose log is public, sees only its hash.

## Later versions

Every change goes through a pull request, merged once the CI is green. Then run `pnpm deploy:prod`. Without a computer, the “Run workflow” button of the “Deploy” workflow, in the Actions tab, does the same.

Before you approve it, the run's page shows every commit since the last deployment, then the files to review: those that encrypt, keep the secrets, show them, or decide what is tested and deployed. If the CI is not green, if it did not run every test, if nobody approved the previous deployment, or if `main` no longer descends from it, the page says so, and you are not asked for anything.

GitHub has this page written by the version that is waiting for your approval. So if someone else, or an agent, was able to merge into `main`, do not rely on it alone: open the comparison GitHub draws itself, `https://github.com/<owner>/<repository>/compare/<tag>...main`, from the latest `deploy-…` tag in the “Tags” tab.

Once approved, the deployment makes these checks again. It also refuses to go out if `main` has moved on since the launch, or if a single file to send, built by a machine that does not have the Cloudflare token, differs from the CI's. It then deploys, checks the live site and creates a `deploy-…` tag. If the check fails, it puts the last approved version back. When the site only refuses to create the test secrets, because its day is full, the new version stays and the log says so: otherwise, filling the day would be enough to keep a fix from going out. If it stops along the way, start a new one: the same version goes out.

`pnpm deploy:prod` is a script in your copy of the repository. If someone else may have pushed code to it, look at what is coming before you pull it (`git fetch`, then `git diff HEAD origin/main`), or use the Actions tab: nothing then runs on your computer.

Every day, `.github/workflows/integrity.yml` checks that the latest deployment was approved, rebuilds it, compares it with the live site and tries two test secrets there. `.github/workflows/protections.yml` checks that the rules and the environment of step 6 are still in place, and that the published Docker image is the one of the latest deployment. If anything fails, GitHub warns you by email.

GitHub deletes a run after 90 days, and its approval with it. The daily check would then fail, and the next deployment would be refused. So “Repository protections” fails from day 75 on: deploy the site again then, even with nothing changed. Past 90 days, start over as the first time. Suspend the rule that protects the `deploy-…` tags (“Settings”, “Rules”, “Rulesets”), remove every one that GitHub has, then put the rule back:

```bash
git ls-remote --tags --refs origin 'refs/tags/deploy-*' | cut -f 2 | OWNER_APPROVED="starting over after 90 days" xargs git push origin --delete
```

## The Docker image

Once the site is live and checked, the deployment starts another workflow, “Docker image”, which publishes the same version as a Docker image, for those who install the service on their own machine ([self-hosting.md](self-hosting.md)). You have nothing more to approve: it checks that you approved this very version. The image goes to GitHub, at the address given by `deployConfig.image`, with the token GitHub lends to every workflow: no account to create, no token to keep.

It is built for both kinds of processors, `amd64` and `arm64`. Before it goes out, it must have started on each of them, and every one of its files must be the one the CI built. It then has two names: the one of this deployment's `deploy-…` tag, and `latest`. GitHub shows two more, `latest-amd64` and `latest-arm64`: these are the two halves that `latest` brings together.

The image of a public repository is public from the first time, and this cannot be undone. If yours stayed private, open it in the “Packages” tab of your profile, then “Package settings” and “Change visibility”.

An image that fails does not affect the site. GitHub's robot starts that run, which can fail without any e-mail being sent: the daily check then tells you, the next day at the latest. The cause is written on the page of the run, in the “Actions” tab. If the failure is temporary, “Re-run failed jobs”, on that page, makes it again, for thirty days and as long as no other deployment has followed. If the run itself did not start, the page of the deployment warns you: start it with “Run workflow”, on `main`. Merge nothing during a deployment: the image is built from `main`, and only goes out if that is the live version.

GitHub signs every image. With its command line, version 2.102.0 or newer, and any account, anyone can check where it comes from:

```bash
gh attestation verify oci://ghcr.io/<you>/<repository>:latest --repo <you>/<repository> --signer-workflow <you>/<repository>/.github/workflows/image.yml --source-ref refs/heads/main
```

The last two options matter. GitHub lets any workflow of the repository publish an image, from any branch and without approval: someone who can write to it could therefore put theirs in place of yours. Its signature would then name another branch, or be missing, and this command would refuse it. Versions of `gh` before 2.102.0, however, take a branch named `MAIN` for `main`. And none would refuse one of your old images put back under the name `latest`: to rule that out too, add `--source-digest` and the commit of the last approved deployment, given by its page in the “Actions” tab.

## If a coding agent works in your copy

Agents (Claude Code, Codex and others) read their instructions in [AGENTS.md](../AGENTS.md), written in French. Every instruction that can be checked is, by the linter, a test, a git hook or the CI. Run `pnpm hooks` once per clone: before every commit and every push, git looks for a forgotten secret, reads the messages, lists what a person must review, then runs `pnpm check`. The CI does that review again on every pull request, with the rules of `main` and not those of the branch.

One door cannot be closed from the repository: the `gh` command. Signed in to your account, it can approve a deployment in your place. So can an agent running on your computer, then, or a tampered package that `pnpm check` would run. Give it an access that cannot:

1. On GitHub, under “Settings”, “Developer settings”, “Fine-grained tokens”, create a token limited to this repository, with an expiry date.
2. Grant it “Read and write” for Contents, Pull requests, Issues and Actions, and nothing for Deployments, Administration, Environments, Secrets or Workflows. It can then push a branch, open a pull request and start a workflow, but neither approve it, nor lift a protection, nor change the CI.
3. Sign `gh` in with this token (`gh auth login --with-token`), then, under “Settings”, “Applications”, revoke the previous access of “GitHub CLI”.

You then approve each deployment from your phone or your browser. A change in `.github/workflows` needs your own access: push it yourself.

## Getting the original's fixes

Your copy does not update itself. Tell it once where the original is:

```bash
git remote add upstream https://github.com/ronael/secret-share.git
```

Then, to take its latest fixes, read them before you merge them:

```bash
git fetch --no-tags upstream && git diff main...upstream/main
```

```bash
git merge upstream/main && pnpm install && pnpm check
```

If there is a conflict, keep your values. Then deploy as usual.

## Publishing the command line tool

A copy has nothing to publish: the original's tool works with it, through `--site https://<domain>` or the `READONCE_SITE` variable, and the one `pnpm build` prepares in `dist/cli` already knows your domain. To publish yours anyway, first give it a name of its own, in `cliConfig.command`, and rewrite `src/cli/README.md` and `src/cli/README.fr.md`: npm refuses a name that is taken.

Deploying the site does not publish it. That is up to you. Raise `cliConfig.version` in `src/project/config/index.ts`, merge that change like any other, wait for a green CI on `main`, then, from a clean clone of that commit:

```bash
pnpm build && npm stage publish ./dist/cli
```

Don't forget the `./`, or npm would look for a GitHub repository named `dist/cli`. You need npm 11.15 or later.

Nobody can install that version yet: it waits for your approval. Check it first, because a published version can never be replaced: `npm stage download`, followed by the identifier shown, gives you back the archive npm received. Then approve it with `npm stage approve` and the same identifier: npm shows a link, where you confirm with your two-factor authentication.
