# Put your own copy online

English · [Français](deploy.fr.md)

Deployment starts from your own machine, and its script speaks your system's language, English or French. No secret is in the repository: the Cloudflare token lives in the macOS keychain. On another platform, adapt `cloudflareEnv` in `scripts/cloudflare.mjs` to your secret manager.

You need a GitHub account, a domain name and, on that machine, Node and pnpm (see [“Try it locally”](../README.md#try-it-locally)), Google Chrome, GnuPG and GitHub's command line, signed in (`gh auth login`).

## The first time

1. Create a Cloudflare account dedicated to the service, with an email address used only for it, a passkey and two-factor authentication. The free plan is enough to start: [security.md](security.md#open-to-everyone) says what it allows.
2. Buy the domain in that account, or add its zone. In the zone's settings, turn off everything that rewrites pages or adds something to them: Email Address Obfuscation, Automatic HTTPS Rewrites, Rocket Loader, Web Analytics, Zaraz, Bot Fight Mode, Speed Brain, and Network Error Logging, which makes the visitors' browser send reports to Cloudflare. The integrity check would fail otherwise, and that is on purpose. Turn on Always Use HTTPS: Cloudflare serves the page without going through the Worker, and this option is what redirects it when it is requested in plain HTTP. Require at least TLS 1.2, turn on DNSSEC and, since the domain sends no email, publish a DMARC policy of `p=reject`: nobody will be able to write in its name. So that `www.<domain>` leads to the site, add a proxied `www` DNS record (an AAAA to `100::` is enough) and a 301 redirect rule to `https://<domain>` (template “Redirect from WWW to root”). Finally, turn on Certificate Transparency Monitoring: Cloudflare then warns you of every certificate issued for the domain, and a fake certificate would allow a perfect copy of the site.

   A subdomain of one you already own works too. But these settings apply to the whole domain: check first what lives there, its email above all.
3. Fork this repository on GitHub, leaving “Copy the `main` branch only” ticked. In the Actions tab, enable the workflows, which GitHub leaves off on a fork: the CI then runs on every commit to `main`. Clone your fork, then run `pnpm install`. The original's `deploy-…` tags, signed with a key that is not yours, would stop the deployment: if your fork has them anyway, `git push --delete origin $(git tag --list 'deploy-*')` removes them.
4. Choose who can create secrets, with `projectConfig.creation` in `src/project/config/index.ts`.
   - `"public"`, the shipped setting: anyone, from the home page, at most 10 secrets or secret requests per minute per IP address, and 3,000 per day for the whole service, including 20 GB of files; as that ceiling gets closer, each connection only gets a share of it. The numbers are set in `limits.creationsPerMinute` (and `ratelimits` in `wrangler.jsonc`; a test checks that they agree), in `limits.daily` and in `limits.lineShares`; a test refuses a daily limit too high for the free plan. You then need an address for reporting an abusive link, in `contact.abuse`: Cloudflare Email Routing can forward `abuse@<domain>` to your inbox, and `pnpm neutralize` erases a reported secret without opening it; a secret request is erased from the dashboard. First read what this commits you to, in [security.md](security.md#open-to-everyone).
   - `"private"`: only the people Cloudflare Access lets in, on `/new`; the home page then offers a demo that sends nothing. In Zero Trust, create the team: even for the free plan, for 50 people, Cloudflare asks for a payment method, and charges nothing. Then create a “Self-hosted” application on the paths `<domain>/new` and `<domain>/api/new`, with a rule that admits only the people allowed to create secrets. Note the “Application Audience (AUD) Tag”. The Worker checks the Access token itself: a configuration mistake blocks creation, it does not open it. The check of the live site, which has no account, then creates no secret: it only makes sure that `/new` does not open to everyone.
5. Replace the original instance's values with yours. A value you forget stays the author's: your files, your visitors or your reports would go to them.

   | File | What you put there |
   | --- | --- |
   | `src/project/config/index.ts` | `name.display`, `domain`, `sourceUrl`, `contact.abuse`, `dashboardConfig.domain` and `deployConfig.githubRepo`; and `comparison` to `false`, because the comparison with other services is about the original |
   | `wrangler.jsonc` | `account_id` (in the Cloudflare dashboard, Workers & Pages, “Account Details”), the domain in `routes` and, if creation is restricted, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` |
   | `wrangler.dashboard.jsonc` | the same `account_id`, and the dashboard's address in `routes` |
   | `.github/ISSUE_TEMPLATE/config.yml` | the address for reporting a vulnerability in your repository; enable “Private vulnerability reporting” there |
   | `CODE_OF_CONDUCT.md`, `CODE_OF_CONDUCT.fr.md` | the same address as `contact.abuse` |
   | `src/client/features/legal/messages`, `projectConfig.legal` | who publishes and hosts the site, even if creation is restricted: the shipped text is that of a private individual who stays anonymous, hosted by Cloudflare |
   | `README.md`, `docs/security.md` and their French versions | your name, your screenshots, and your repository in the `gh attestation verify` command |

   Without a public repository, `sourceUrl` is `null`; if creation is restricted, `contact.abuse` can be too. Leave the `secret-share` names alone: visitors never see them, and the encryption uses that word. Keep `LICENSE` as it is too: the MIT license asks for its copyright line to stay.

   The repository ships visible to search engines: until launch, set `projectConfig.preview.indexed` to `false`. Then run `pnpm preview-image`, which redraws, with your name, the image a messaging app shows when a link is pasted.
6. Create a key used only for deployments, with no name or address: its fingerprint is public, and it leads to none of your identities. gpg asks for a passphrase; keep it in your password manager.

   ```bash
   gpg --quick-generate-key "secret-share deploy" ed25519 sign 2y
   ```

   Put its fingerprint in `deployConfig.signingKeyFingerprint` and in `SIGNING_KEY` in `.github/workflows/integrity.yml` (a test checks that they agree), then export its public key, with which the daily check verifies deployment signatures:

   ```bash
   gpg --armor --export-options export-minimal --export-filter "keep-uid=uid = secret-share deploy" --export <fingerprint> > .github/deploy-key.asc
   ```

   Before it expires, extend it (`gpg --quick-set-expire <fingerprint> 2y`) and export it again.
7. Commit, push, wait for a green CI.
8. Create an API token from the “Edit Cloudflare Workers” template, limited to the account and to the domain's zone, with an expiry date. Store it in the keychain (the command asks for the value without showing it):

   ```bash
   security add-generic-password -a "$USER" -s secret-share-deploy -w
   ```

9. Activate R2 in the Cloudflare dashboard: it goes through a checkout, once, and the first 10 gigabytes are free. Then create the storage, in the European Union:

   ```bash
   CLOUDFLARE_API_TOKEN="$(security find-generic-password -s secret-share-deploy -w)" pnpm exec wrangler r2 bucket create secret-share-blobs --jurisdiction eu
   ```

   Every deployment applies the rule in `r2-lifecycle.json` to it: the storage itself deletes anything older than 8 days. It is only a safety net, since the Worker erases each secret much earlier.
10. Run the dry run. It does everything that comes before the signature, and names the missing tools and the original's values left in the settings, in `.github` or in the code of conduct. It tries neither the signature nor your Cloudflare account: if one of them then stops the deployment, nothing is online yet, so fix it and run the same command again.

    ```bash
    pnpm deploy:dry-run
    ```

    Then the deployment:

    ```bash
    pnpm deploy:prod
    ```

    The first time, the script also asks for a `workers.dev` name, which is public: Cloudflare requires one from every account before any upload, even if the site never uses it. Wait for the end before opening the site: looked up too early, a brand-new address stays unreachable from your network for half an hour.
11. The dashboard goes last, once the site is live and checked, and the script then prints a link. Open it in the browser where you want to create the passkey: it works once, within the hour.
12. Enable the daily check, “Live site integrity”, on its own page in the Actions tab: GitHub turns it off separately on a fork. Before the deployment, it would fail every day.
13. The site answers only over HTTPS and asks browsers never to call it any other way. To make that true from the very first visit, submit the domain to <https://hstspreload.org>. Do it only if all its subdomains will stay on HTTPS: getting out takes months.
14. On launch day, set `projectConfig.preview.indexed` back to `true`: the pages stop asking search engines to ignore them, and the build gives them the list, in `sitemap.xml`. The title, the description and the image, one per language, that a messaging app shows when a link is pasted come from the same config; after changing that title or the site's colours, redraw the images with `pnpm preview-image`.

If Cloudflare refuses the European jurisdiction for Durable Objects on your plan, set `DO_JURISDICTION` to `none` in `wrangler.jsonc` and adapt the configuration test. The R2 storage stays in the European Union; the Durable Objects, which hold only hashes, dates and, for a secret request, its encrypted keys and answer, are then no longer kept there.

## The dashboard

`pnpm deploy:prod` also puts a private dashboard online, at `https://dashboard.<domain>`. It first says, in one sentence, whether anything needs your attention: the site no longer answers, visitors run into errors, the daily check failed or stopped, the daily limit is close, usage is out of the ordinary. It then shows the usage of the last thirty days, in numbers only, and erases a reported link without opening it. Its page asks GitHub without an account, which requires a public repository.

It opens with the passkey and nothing else: no password, no email, no account to create. You create it once, and your password manager or your device keeps it. If you lose it, or want to change it, `pnpm passkey` gives a new link, using the Cloudflare token in the keychain. The new one replaces the old one and closes the open sessions.

## Later versions

Commit, push to `main`, wait for a green CI, then run `pnpm deploy:prod`. The script refuses if the tree is not clean or if `main` is not up to date with GitHub. It shows the commits since the last deployment, whose signature it verifies, and waits for you to type “yes”. Only then does it run the tests, refuse if the CI is not green or if your built files differ from the CI's, sign a `deploy-…` tag with your GPG key, deploy, check the live site and push the tag. If it stops along the way after signing, run the same command again: it resumes that deployment, without asking you to review or sign it again.

The script itself comes from the repository. If someone else may have pushed code to it, look at what is coming before you pull it: `git fetch`, then `git diff HEAD origin/main`.

Every day, `.github/workflows/integrity.yml` verifies the signature of the latest deployment, rebuilds it, compares it with the live site and tries two test secrets there. If anything fails, GitHub warns you by email.

## Getting the original's fixes

Your copy receives nothing by itself. Tell it once where the original is:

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

If there is a conflict, keep your values. The rest is an ordinary deployment.

## Publishing the command line tool

A copy has nothing to publish: the original's tool works with it, through `--site https://<domain>` or the `READONCE_SITE` variable, and the one `pnpm build` prepares in `dist/cli` already knows your domain. To publish yours anyway, first give it a name of its own, in `cliConfig.command`, and rewrite `src/cli/README.md` and `src/cli/README.fr.md`: npm refuses a name that is taken.

Deploying does not publish it: only you do. Raise `cliConfig.version` in `src/project/config/index.ts`, push to `main`, wait for a green CI, then, from a clean clone of that commit:

```bash
pnpm build && npm publish ./dist/cli
```

The `./` matters: without it, npm would look for a GitHub repository named `dist/cli`.

The first time, also add `npm install -g readonce` to the tool's two READMEs. The command is not there yet: as long as the name is not yours, someone else could take it, and it would install their package.
