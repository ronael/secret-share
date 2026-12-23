# Security: what is protected, what is not

English · [Français](security.fr.md)

## The principle

The sender's browser draws a random 32-byte key, encrypts the content (AES-256-GCM, files in 64 KiB records) and sends the server only the ciphertext. The server stores it at an address it draws at random, and returns that address. The link carries the address and the key in its fragment, after the `#`: browsers never transmit that part, and the page removes it from the address bar as soon as it loads. The link ends with four check characters: a link damaged on the way, by an incomplete copy or a changed character, is recognized on the spot, before any request to the server, which would otherwise count a failed attempt. To open the secret, the page sends the address and a token derived from the key, never the key. Of that token, the server keeps only the hash, received at creation: enough to recognize it at opening, never enough to decrypt. A secret opens for one page only. Once that page has received and decrypted everything, it says so, and the server erases the content; without an opening, the server erases it at expiry.

If the connection drops in between, nothing is lost: the page that opened the secret can ask for it again for 15 minutes (`limits.receiveWindowSeconds`), and a large file for the time it takes to download at 500 kbit/s (`limits.receiveBitsPerSecond`), that is 27 minutes for 100 MB, even if it expires in the meantime, then the server erases it. The page is recognized by a token drawn at random when it loads, which it keeps with the link in its tab's state, even across a reload, and of which the server keeps only the hash. A file counts as received only when someone clicks “Save the file”: until then, the server keeps the ciphertext, no longer than that time. For any other page, even with the link, the secret has already been opened. The page says “The server has erased it” only when the server has confirmed it. If the storage does not answer when it is time to erase, access is already closed: the server tries again a minute later, then every hour. As a last resort, the storage itself deletes anything older than 8 days.

The sender also gets a status link, to keep to themselves. After the `#`, it carries the secret's address and a token drawn at random, unrelated to the key: it says whether the secret is still waiting, and erases it on request as long as nobody has opened it, without ever allowing anyone to read it. The server keeps only the hash of that token, and receives the token itself only to erase. This link does stay in the address bar and in the browser's history, so that the sender can come back to it: whoever found it could make the secret disappear, not learn it.

An optional passphrase is mixed into the link's key (PBKDF2-SHA-256, 600,000 iterations). Spaces at either end do not count: a masked field does not show them. The server destroys the secret after 5 wrong attempts, so an intercepted link is not enough.

The page keeps nothing about a secret on the device, except while opening it: the tab then holds the link and the reader token in its own state, so that a reload picks up where it left off, and forgets them as soon as everything has arrived. Apart from that, it remembers only one thing: the language, once someone picks it with the button at the top of the page. It also asks the browser not to translate, correct or suggest anything in what is typed there, because those aids sometimes send the text to their vendor. An extension allowed to read pages does see the text.

The service depends on no server you administer: the Worker, the Durable Objects and the storage are at Cloudflare, in an account dedicated to the service. If one of your servers is compromised, or someone else has access to it, the service is not affected.

## Asking for a secret

The other way round: instead of sending a secret, you ask for one. The page gives two links. The first is to be sent: it lets someone answer, only once, never read the answer, even with a copy of everything the server keeps. The second is to be kept: it alone opens the answer, and if it is lost, nobody can read it, not even the service.

Whoever answers drops an ordinary secret, with all the protections described above. Their browser then encrypts the link of that secret for the key of whoever asked (HPKE, RFC 9180), and the server stores it without being able to read it. The link that was sent carries the fingerprint of that key: if the server showed another one, the page would stop before letting anyone write anything. The details are in [format.md](format.md#a-request-for-a-secret).

The service cannot tell who is on the other side, either way:

- Whoever answers does not know who is asking. A scammer can create a request and pretend to be a bank. The page says so before letting anyone write, and shows no text chosen by whoever asks, neither a name nor a message, which would make it look official. A reported request is cancelled from the dashboard, with its link, without reading anything.
- Whoever asks does not know who answered. Anyone who had the link could, and only the first answer counts. Someone who intercepts the link will read nothing, but can drop a fake secret. The person who was expected is then told that someone already answered, and advised to say so. Check by another means anything that would be serious to believe wrongly, such as an account number.

A request waits 7 days (`limits.requestSeconds`). Once answered, it keeps its answer 7 more days, and the secret that was dropped lives 7 days too. The page that waits asks the server less and less often, and never while it is not on screen. The server knows that a request exists, and whether it was answered. Nothing it keeps says which secret answers it, but the two arrive a few seconds apart.

## Depending on what is compromised

| Compromised | What the attacker gets | What stays protected |
| --- | --- | --- |
| Another of your servers (a VPS, for example) | Nothing related to this service | Everything |
| The Cloudflare storage (R2, Durable Objects) | Ciphertext (all texts at the same size, files to within 64 KiB), dates, token hashes | All contents, past and future |
| The Cloudflare account or the deployment token | The ability to serve modified code that would steal the secrets created or opened afterwards, and that can stay in the browsers that received it (see “After an intrusion”) | Secrets already read or expired. The daily check sees a mistake or a crude change, not a careful attacker, who can keep the right version for it |
| A library shipped to the browser (React, Motion) | A tampered update would see secrets in clear text, when they are created and when they are opened | Nothing, if it gets through. Hence the exact versions, the seven days of waiting before installing a new version, and the review of every update, which Dependabot proposes once a month |
| The GitHub account | The ability to push code | Production: nothing is deployed without your machine, your GPG key and your “yes” after review. The deployment script does come from the same repository, though: review what you pull before running any command |
| The dashboard's passkey, or a browser where it is open | Each day's totals, and the means to erase a secret or a request whose link they already have | All contents: the dashboard has no access to the storage, and does not know which secrets exist |
| The channel the link goes through (chat, email) | The link, hence the content if they open it first | Nothing, except with a passphrase sent through another channel; the recipient will see that the secret was already opened and will know the link leaked. As long as nobody has opened it, the sender can erase it with the status link |
| The channel the link of a request goes through | The means to answer with a fake secret, before the person who was expected | The real answer: this link never allows reading it. The person who was expected will see that someone already answered |
| The private link of a request | The answer, if they open it first | Nothing. As long as nobody has answered, whoever asked can cancel |
| The sender's or the recipient's device | What that device sees | Nothing: no encryption protects against an infected device |

## The limits

The code that encrypts is served by the site on every visit. Someone who controlled the Cloudflare account could serve a tampered version; that is the limit of any encryption application in a browser, since no browser checks a site's code by itself. The reproducible build, the hashes published by the CI and the daily check make a mistake visible, or a tampered version served without care. A careful attacker can recognize the check, by its browser or by GitHub's addresses, which are public, and serve the right version to it alone, or tamper with the version served to certain visitors only, chosen for example by IP address. An ordinary visit, on the other hand, cannot be recognized: anyone can check their own, after the fact (see “Check your own visit”). And these checks prevent nothing. The dedicated account with a passkey and the token kept in the keychain are therefore the two protections that matter most.

The daily check first verifies the signature of the latest `deploy-…` tag with the public key in `.github/deploy-key.asc`, then rebuilds it and compares it with the site, in Google Chrome: every file received, its security headers, then two test secrets, a text and a file, created, opened exactly as sent and refused to a second browser. The text's status link must also report it as opened. A tag pushed by someone else, without the key, makes it fail, and so does their disappearance. The deployment script verifies the same signature, shows what has changed since, then waits for your “yes” before running the tests and the build: they are code too, and would run on your machine.

All of this is about what the browser receives. The server's program cannot be compared with the published code: the check only sees that a test secret opens once. Modified, that program could keep the ciphertext or hand it out twice, without being able to read it.

The page is never cached, and it gives the full hash of its script and stylesheet: the browser refuses any other content. A fix therefore applies from the next visit on, including in a tab that a phone restores. Only a page that is already open keeps the old script, until it is reloaded. This holds for the pages we serve: a tampered page chooses how long the browser keeps it (see “After an intrusion”).

Cloudflare sees metadata: IP addresses, times, rounded sizes and, when creation is restricted, the Access identity of the person creating. The Worker's per-request logs are turned off, but Cloudflare's own logs exist.

Anyone who has the link can find out, without opening it, whether the secret is still waiting, whether it is a text or a file, its encrypted size (the same for all texts, rounded to 64 KiB for a file) and its expiry. That is what lets the page say right away that a link has already been used. The secret's address is enough for that, without the key. It is also enough to use up the attempts and have the secret erased, never to read it. It cannot be guessed: 16 bytes, drawn at random by the server. And the page sends it in a header, not in the URL of its requests, which ends up in logs.

The status link shows no more than that. The sender learns that the secret was opened, not by whom, nor when, short of checking over and over. By whom, the server does not know. It keeps the time until the page confirms that it has received everything, or until its time runs out; after that, only the day remains, and the server shows it to nobody. And “opened” does not mean “read by the right person”: that is for the sender to ask.

For a destroyed secret, the server keeps a tombstone for 30 days (`limits.tombstoneSeconds`): the address, the reason (opened, expired without being read, too many attempts, erased by the sender) and the day it will itself be erased, with no size and no content. It avoids a false alarm: an expired link does not say that someone read it before you. If the page that opened the secret never confirmed that it had received everything, the tombstone also keeps the hash of its token, to tell that page, and no other, that nobody else read it.

After those 30 days, the tombstone disappears, and the link answers as if it had never existed: whoever opens it then no longer learns whether it was read. It will never work again, though. Every secret gets a new address, which nobody chooses, not even the person who creates it: keeping an old link does not let anyone drop something else there. Visiting an unknown link writes nothing either, otherwise a script would fill the storage with fake links.

Cloudflare itself keeps the history of Durable Objects for 30 days: whoever controls the account could find the past state of a secret there, that is a hash, a size and dates. The content is never in it: it lives in R2, where a deletion is final.

The link stays in the chat app where it was pasted. The browser that visits it can also keep it in its history, key included, and sync it with other devices: the page removes it from the address bar, but cannot erase it from there. A private window keeps nothing. The link is useless after opening, but it opens the secret as long as nobody has read it.

A few apps rewrite the `#` of a link as `%23`: what follows it is then no longer a fragment, and goes to the server with the address. The page does not open such a link, since its key has traveled; it says so, and advises asking for a new one. A rewritten status link still works: its token can only erase, which the server can already do.

The link's QR code is shown only on request, because a photo of the screen is then enough to open the secret. Scan it with the phone's camera: a scanning app can keep the address in its history, key included, or send it to a service that checks it.

Once opened, the secret stays on screen only while you look at the page. Switching to another tab or app, or locking the screen, hides it: the text leaves the page, noise takes its place, and “Show the secret” brings it back. On a computer, a window that is merely behind another does not hide it, so that you can copy from one to the other by hand. A phone also hides it in its tab overview, and as soon as you touch the address bar.

One case is beyond the page's reach: an iPhone takes the picture for its app switcher before telling the page that you are leaving (measured on iOS 27). On a phone or a tablet, “Copy the secret” therefore hides the text at once, since people usually leave to paste it elsewhere. But if you read it without copying it, then leave the browser, that picture shows the secret until you come back; and if you lock the screen, it reappears for a fraction of a second when you unlock, before the page takes over with the secret hidden. On a shared device, hide it before leaving, or close the tab.

The page empties itself when you move to another address, and “Back” shows nothing. Safari is the exception: it takes a picture of a page as you leave it, and the back swipe reveals that picture. On an iPhone, it shows only noise, because touching the address bar has already hidden the secret. On an iPad or a Mac, where the page does not hide for so little, it may still show it: only closing the tab erases the picture. The site's own links avoid the problem, because they open a new tab or take the page's place.

A weak passphrase can be guessed offline by someone who has both the link and the stored ciphertext. The 5 attempts limit only guesses made online.

A secret uses no public-key cryptography: AES-256 and SHA-256 remain secure against known quantum computers. Only the answer to a request does (P-256), and the key in the link that was sent is always mixed in: to read it, a quantum computer able to break P-256 would also need that link, and a copy of the server. The HTTPS connection to Cloudflare uses hybrid post-quantum key exchange when the browser offers it.

## Check your own visit

The daily check can be recognized; an ordinary visit cannot. Anyone can therefore record their own and compare it, offline, with the build:

1. Open a private window, whose cache is empty: every file comes from the network there, and the recording keeps its content.
2. Open the developer tools on the Network tab, and only then type the site's address. Do not reload the page or tick “Disable cache”: both change the requests, which a server could notice.
3. Once the page is shown, without creating or opening a secret, export the Network tab as HAR: Chrome, Edge, Firefox and Safari all offer it.
4. Build the latest deployment, as for `pnpm live-check` (README, “Verify”), then compare:

```bash
pnpm live-check --har path/to/export.har https://<domain>
```

Nothing is requested from the site: the command reads the export, and says whether every file received carries the build's hash and the code's headers, and whether the page received a file that is not part of the build. It refuses an export that contains the link of a secret, of its status or of a request: each carries a key or a token. This check covers only the recorded visit: it does not protect the next one, and says nothing about what your usual browser may have kept from a past visit. But since nobody knows which visitor is recording, it makes serving a tampered version to anyone risky.

The commit shown in the footer helps find the live code, it proves nothing: a tampered version would write whatever it wants there. Only comparing the files counts.

For the code alone, there is no need to build. GitHub signs the hash of every file the CI builds from `main`, and the signature goes into Sigstore's public log, where nothing is erased. Since nothing goes live without a green CI, every file on the site is signed. The page is enough: it gives the full hash of its script and stylesheet, and the browser refuses any other content. Save the page from the Network tab, then, with GitHub's command line and any account:

```bash
gh attestation verify index.html --repo ronael/secret-share --source-ref refs/heads/main
```

The command confirms that this repository's CI built that page from `main`. It does not say that the code is safe, nor that it is the latest version: an old page keeps its signature, even if a flaw has been fixed since. The security headers are not signed: only the full comparison covers them.

## From a terminal

The command line tool (`src/cli`) encrypts with the same code as the page, but that code is already on your disk: the site cannot serve another one at the moment you send a secret. The page's main limit is therefore gone (see “The limits”), but only for whoever uses the tool: the person who opens the link in their browser still depends on the page. Another limit takes its place: installing the tool. A tampered package, in the first version or in an update, would see everything. `readonce --version` gives the commit it comes from, and `pnpm build` on that commit gives back the same bytes, whose hashes are listed in `dist/cli-manifest.json`: compare them with the installed package, and look at what changed before you update. GitHub signs them like the site's (see “Check your own visit”): one command is therefore enough to know whether the installed file comes from this repository's CI.

```bash
gh attestation verify "$(npm root -g)/readonce/readonce.mjs" --repo ronael/secret-share --source-ref refs/heads/main
```

A secret given as an argument would stay in the terminal's history, and any program on the computer could read it while the command runs. The tool refuses it, without repeating what was typed. A link can be an argument, since it is of no use once opened. Until then, however, the history is enough to open the secret: if others can read it, run `readonce open` on its own, which asks for the link without showing it. An opened text stays in the lines the terminal window keeps; `--output` writes it to a file instead, which only you can read if it is new.

The tool writes nothing else to the disk, not even what it would take to resume an interrupted opening. If it stops between opening and saving, the secret is lost, and it says so. So before opening, it checks that the place will do; it waits for the network for as long as the server keeps the content; and it confirms receipt, which has the server erase its copy, only once the file is on the disk.

The Worker refuses a write that comes from another site's page, which it recognizes by the `Origin` header every browser sets. The tool puts the address of the instance it talks to there. It bypasses nothing: this check protects someone browsing from a page that would act in their name, and a terminal opens no page. The limit per IP address and the daily cap apply to it as to everyone.

## Open to everyone

With `projectConfig.creation` set to `"public"`, anyone can drop a secret from the home page, without an account. The Worker limits each IP address to 10 creations per minute (`limits.creationsPerMinute`); for IPv6, the limit applies to the /56 block, what providers most often assign to a subscriber, who can switch addresses within it at will. On a mobile network, where each device only gets a /64 block, neighbors therefore share this counter. The address only serves as the key of this counter, kept by Cloudflare; the service records it nowhere. The counter is kept separately in each Cloudflare location and remains approximate: it slows down a script run from one machine, it does not stop abuse spread over many addresses.

A ceiling applies to the whole service, whatever the address: 3,000 secrets and secret requests per UTC day, including 20 GB of files (`limits.daily`), counted each day by a Durable Object that receives only sizes, how a secret ended and what a visitor was trying to do when the service failed, never which secret it was. A file's bytes count as they arrive, not when it is announced: announcing large files without sending them blocks nobody. Beyond that, creation is refused until midnight UTC, and the page says so; once the 20 GB are reached, texts still go through. With at most 7 days of retention, storage never holds the files of more than nine days, that is 180 GB. Sending a file part and assembling the file can be repeated only a few times (`limits.sendsPerPart`), because each is a billed operation. During an outage, the page waits for the network to come back, for a minute at most, without sending anything: an outage costs a single send. At worst, storage therefore costs a few dollars a month. The flip side: a script can exhaust this ceiling and block creation until the next day. From a single line, it takes five hours to exhaust the creations, and twenty minutes for files, provided it really sends them, at more than 130 Mbit/s. The ceiling never affects opening the secrets already created.

These totals stay for 60 days (`limits.totalsDays`), then disappear: secrets created, secret requests, volume of files, secrets opened, expired, erased by the person who sent them, or destroyed after too many attempts, and service errors, by what the visitor was trying to do (create, open, download, other). They are numbers, with no IP address, no id, no error message and no time. On a day when a single secret went through, they still tell whether it was opened that day. They feed the dashboard (README, “The dashboard”), a separate Worker that shows them only to whoever presents its passkey (see “How the dashboard opens”). It can ask the service for only two things, these totals and the erasure of a secret or a request whose id it is given, through an entry point with no address on the Internet (`src/worker/operations.ts`). None of its code goes into the site's files.

Cloudflare's free plan is enough to start. At the ceiling of 3,000 secrets, the Durable Objects stay within its 100,000 writes a day and its 5 GB of storage, tombstones included; a test checks it, counting one send per file part. Two things are beyond the reach of the settings. R2 bills what goes over 10 GB stored, even on the free plan. And the whole account gets 100,000 requests a day to the Worker. The page and its files do not use them: Cloudflare serves them without calling it, free and without limit. That leaves the API and the creation page, four requests per text from creation to opening, so 12,000 at the ceiling of 3,000 texts, plus one each time a sender checks on theirs. Once those requests are used up, by success or by a script, the page still shows, but creating and opening fail until midnight UTC; the page says so, with the time it reopens, and a secret that expires in the meantime is lost. The paid plan lifts that limit and bills the requests beyond those it includes.

The risks are those of any anonymous drop service. The domain can be used to spread malicious files, since nobody, not even you, can read what is dropped. That is what shut down Firefox Send in 2020. Files are therefore limited to 100 MB (`limits.fileMaxBytes`), enough for a document or an archive, too little to turn the service into a video host. The recipient is warned when a file is of a dangerous type (program, script, document with macros, web page, SVG image) or when a ZIP archive holds one, and its name is stripped of the characters that disguise an extension. A reporting address is mandatory (`contact.abuse`): the deployment script refuses open creation without it, and every page shows it. A reported link that has not been used yet can be neutralized without opening it, so without downloading or decrypting what it holds: `pnpm neutralize` asks for the link, keeps only the secret's id and sends five wrong tokens. The server then erases it as it would for anyone wrong five times, and the recipient will read that it was erased after too many attempts. The dashboard does the same without those attempts: its page looks for the id in what you paste, and sends nothing else. Also set a billing alert on the Cloudflare account. To go back, set `creation` to `"private"` and follow the Access step of the README.

## How the dashboard opens

A passkey opens the dashboard, and nothing else does: no password to guess, no email to hijack, no account with a third party. It is created with a link that works once, within the hour (`dashboardConfig.setupLinkSeconds`). Preparing that link takes the Cloudflare account or its deployment token: the Worker receives only its hash and the time it ends, in a secret setting. As long as no passkey has been created, the dashboard stays closed to everyone.

The Worker keeps the public half of the passkey and the hashes of the open sessions, which is enough to recognize, never to get in. Each time, it checks the signature, the address of the page and the signed challenge, which works once, within five minutes. That verification is written in this repository, without a library: WebCrypto does the computing, and the official examples of the WebAuthn standard serve as tests (`src/dashboard/worker/passkey.ts`). A session lasts 7 days (`dashboardConfig.sessionSeconds`), in a cookie the page cannot read and the browser never sends to the site.

The dashboard is therefore as well protected as the place where you keep the passkey. The Worker asks for the person to be verified, with a face, a finger or a code, without requiring it: some password managers would then demand their master password at every entry. In a manager that is already unlocked, one click can therefore be enough. If you lose the passkey, or a device where the dashboard is open, run `pnpm passkey` and create another one: the old one no longer opens anything, and every session closes.

## What to check regularly

Every month, review and merge the updates Dependabot proposes, after a green CI, and redeploy. Read the audit logs of the Cloudflare account and of Access: any sign-in or change you do not recognize is an incident. Check that the integrity check still runs (GitHub suspends it after 60 days without activity on a public repository): the dashboard says so by itself.

Every year, extend the GPG key before it expires, then export its public key again into `.github/deploy-key.asc`: its fingerprint does not change, but its expiry date does. The deployment script gives the command and refuses until the file is up to date. Renew the Cloudflare token before its end date. Move `compatibility_date` forward in `wrangler.jsonc` after reading Cloudflare's changes. Compare the number of PBKDF2 iterations with OWASP's current recommendations. That number is fixed by version 1 of the link format: raising it requires a version 2, with version 1 still readable during the 7 days old links can still be used.

If the integrity check fails, stop using the service until you understand why: either a zone setting rewrites the pages, or someone deployed in your place (see “After an intrusion”), or a test secret did not get through, and the report says whether it was the text or the file. If a recipient finds a secret already opened without having opened it, consider the content known to a third party and change it at the source.

## After an intrusion

If someone may have served code other than yours, putting the right code back is not enough. A tampered page can ask the browser to keep it for a year, or install a service worker there, a program that answers in place of the site. The people who received it then find it again on their next visit, even with the site repaired. In this order:

1. Take the account back, from a healthy device: delete every token, close the other sessions, review the members and the audit log, then create a new token.
2. Set `projectConfig.clearSiteData` to `true`, commit, push, then run `pnpm deploy:prod`. Every response then carries `Clear-Site-Data: "cache", "storage"`, which asks the browser to erase everything the site left there, and this new commit changes the script's name.
3. Leave this setting on for several weeks: only the browsers that come back in the meantime are cleaned. During that time, the site loads more slowly and forgets the chosen language. Then set it back to `false`, and redeploy.
4. Warn people elsewhere than on the site, for example at the top of the README and where you made it known: anyone who still has the tampered page only reads what it is willing to show. Say from when to when it may have been served, that the secrets created or opened during that time must be changed, and that the site's data must be erased in the browser's settings.
