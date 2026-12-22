# Security: what is protected, what is not

English · [Français](security.fr.md)

## The principle

The sender's browser draws a random 32-byte key, encrypts the content (AES-256-GCM, files in 64 KiB records) and sends the server only the ciphertext. The server stores it at an address it draws at random, and returns that address. The link carries the address and the key in its fragment, after the `#`: browsers never transmit that part, and the page removes it from the address bar as soon as it loads. The link ends with four check characters: a link damaged on the way, by an incomplete copy or a changed character, is recognized on the spot, before any request to the server, which would otherwise count a failed attempt. To open the secret, the page sends the address and a token derived from the key, never the key. Of that token, the server keeps only the hash, received at creation: enough to recognize it at opening, never enough to decrypt. A secret opens for one page only. Once that page has received and decrypted everything, it says so, and the server erases the content; without an opening, the server erases it at expiry.

If the connection drops in between, nothing is lost: the page that opened the secret can ask for it again for 15 minutes (`limits.receiveWindowSeconds`), even if it expires in the meantime, then the server erases it. The page is recognized by a token drawn at random when it loads, which it keeps with the link in its tab's state, even across a reload, and of which the server keeps only the hash. A file counts as received only when someone clicks “Save the file”: until then, the server keeps the ciphertext, 15 minutes at most. For any other page, even with the link, the secret has already been opened. The page says “The server has erased it” only when the server has confirmed it. If the storage does not answer when it is time to erase, access is already closed: the server tries again a minute later, then every hour. As a last resort, the storage itself deletes anything older than 8 days.

An optional passphrase is mixed into the link's key (PBKDF2-SHA-256, 600,000 iterations). Spaces at either end do not count: a masked field does not show them. The server destroys the secret after 5 wrong attempts, so an intercepted link is not enough.

The page keeps nothing about a secret on the device, except while opening it: the tab then holds the link and the reader token in its own state, so that a reload picks up where it left off, and forgets them as soon as everything has arrived. Apart from that, it remembers only one thing: the language, once someone picks it with the button at the top of the page. It also asks the browser not to translate, correct or suggest anything in what is typed there, because those aids sometimes send the text to their vendor. An extension allowed to read pages does see the text.

The service depends on no server you administer: the Worker, the Durable Objects and the storage are at Cloudflare, in an account dedicated to the service. If one of your servers is compromised, or someone else has access to it, the service is not affected.

## Depending on what is compromised

| Compromised | What the attacker gets | What stays protected |
| --- | --- | --- |
| Another of your servers (a VPS, for example) | Nothing related to this service | Everything |
| The Cloudflare storage (R2, Durable Objects) | Ciphertext (all texts at the same size, files to within 64 KiB), dates, token hashes | All contents, past and future |
| The Cloudflare account or the deployment token | The ability to serve modified code that would steal the secrets created or opened afterwards | Secrets already read or expired. The daily check sees a modified version served to everyone, not a version reserved for certain visitors |
| The GitHub account | The ability to push code | Production: nothing is deployed without your machine, your GPG key and your “yes” after review. The deployment script does come from the same repository, though: review what you pull before running any command |
| The channel the link goes through (chat, email) | The link, hence the content if they open it first | Nothing, except with a passphrase sent through another channel; the recipient will see that the secret was already opened and will know the link leaked |
| The sender's or the recipient's device | What that device sees | Nothing: no encryption protects against an infected device |

## The limits

The code that encrypts is served by the site on every visit. Someone who controlled the Cloudflare account could serve a tampered version; that is the limit of any encryption application in a browser. The reproducible build, the hashes published by the CI and the daily check make a tampered version served to everyone visible. They do not see a version reserved for certain visitors, chosen for example by IP address, and they prevent nothing. The dedicated account with a passkey and the token kept in the keychain are therefore the two protections that matter most.

The daily check first verifies the signature of the latest `deploy-…` tag with the public key in `.github/deploy-key.asc`, then rebuilds it and compares it with the site. A tag pushed by someone else, without the key, makes it fail, and so does their disappearance. The deployment script verifies the same signature, shows what has changed since, then waits for your “yes” before running the tests and the build: they are code too, and would run on your machine.

The page is never cached, and it refers to its script by the hash of its content. A fix therefore applies from the next visit on, including in a tab that a phone restores. Only a page that is already open keeps the old script, until it is reloaded.

Cloudflare sees metadata: IP addresses, times, rounded sizes and, when creation is restricted, the Access identity of the person creating. The Worker's per-request logs are turned off, but Cloudflare's own logs exist.

Anyone who has the link can find out, without opening it, whether the secret is still waiting, whether it is a text or a file, its encrypted size (the same for all texts, rounded to 64 KiB for a file) and its expiry. That is what lets the page say right away that a link has already been used. The secret's address is enough for that, without the key. It is also enough to use up the attempts and have the secret erased, never to read it. It cannot be guessed: 16 bytes, drawn at random by the server. And the page sends it in a header, not in the URL of its requests, which ends up in logs.

For a destroyed secret, the server keeps a tombstone for 30 days (`limits.tombstoneSeconds`): the address, the reason (opened, expired without being read, too many attempts) and the day it will itself be erased, with no size and no content. It avoids a false alarm: an expired link does not say that someone read it before you. If the page that opened the secret never confirmed that it had received everything, the tombstone also keeps the hash of its token, to tell that page, and no other, that nobody else read it.

After those 30 days, the tombstone disappears, and the link answers as if it had never existed: whoever opens it then no longer learns whether it was read. It will never work again, though. Every secret gets a new address, which nobody chooses, not even the person who creates it: keeping an old link does not let anyone drop something else there. Visiting an unknown link writes nothing either, otherwise a script would fill the storage with fake links.

Cloudflare itself keeps the history of Durable Objects for 30 days: whoever controls the account could find the past state of a secret there, that is a hash, a size and dates. The content is never in it: it lives in R2, where a deletion is final.

The link stays in the chat app where it was pasted. The browser that visits it can also keep it in its history, key included, and sync it with other devices: the page removes it from the address bar, but cannot erase it from there. A private window keeps nothing. The link is useless after opening, but it opens the secret as long as nobody has read it.

Once opened, the secret stays on screen only while you look at the page. Switching to another tab or app, or locking the screen, hides it: the text leaves the page, noise takes its place, and “Show the secret” brings it back. On a computer, a window that is merely behind another does not hide it, so that you can copy from one to the other by hand. A phone also hides it in its tab overview, and as soon as you touch the address bar.

One case is beyond the page's reach: an iPhone takes the picture for its app switcher before telling the page that you are leaving (measured on iOS 27). On a phone or a tablet, “Copy the secret” therefore hides the text at once, since people usually leave to paste it elsewhere. But if you read it without copying it, then leave the browser, that picture shows the secret until you come back; and if you lock the screen, it reappears for a fraction of a second when you unlock, before the page takes over with the secret hidden. On a shared device, hide it before leaving, or close the tab.

The page empties itself when you move to another address, and “Back” shows nothing. Safari is the exception: it takes a picture of a page as you leave it, and the back swipe reveals that picture. On an iPhone, it shows only noise, because touching the address bar has already hidden the secret. On an iPad or a Mac, where the page does not hide for so little, it may still show it: only closing the tab erases the picture. The site's own links avoid the problem, because they open a new tab or take the page's place.

A weak passphrase can be guessed offline by someone who has both the link and the stored ciphertext. The 5 attempts limit only guesses made online.

The encryption uses no public-key cryptography: AES-256 and SHA-256 remain secure against known quantum computers. The HTTPS connection to Cloudflare uses hybrid post-quantum key exchange when the browser offers it.

## Open to everyone

With `projectConfig.creation` set to `"public"`, anyone can drop a secret from the home page, without an account. The Worker limits each IP address to 10 creations per minute (`limits.creationsPerMinute`); for IPv6, the limit applies to the /64 block the provider assigns to the subscriber, who can switch addresses within it at will. The address only serves as the key of this counter, kept by Cloudflare; the service records it nowhere. The counter is kept separately in each Cloudflare location and remains approximate: it slows down a script run from one machine, it does not stop abuse spread over many addresses.

A ceiling applies to the whole service, whatever the address: 3,000 secrets per UTC day, including 20 GB of files (`limits.daily`), counted by a Durable Object that receives only sizes. Beyond that, creation is refused until midnight UTC, and the page says so; once the 20 GB are reached, texts still go through. With at most 7 days of retention, storage never holds the files of more than nine days, that is 180 GB. Sending a file part and assembling the file can be repeated only a few times (`limits.sendsPerPart`), because each is a billed operation. At worst, storage therefore costs a few dollars a month. The flip side: a script can exhaust this ceiling and block creation until the next day. From a single address, it takes twenty minutes for files, if it announces large ones, and five hours for everything else. The ceiling never affects opening the secrets already created.

Cloudflare's free plan is enough to start. At the ceiling of 3,000 secrets, the Durable Objects stay within its 100,000 writes a day and its 5 GB of storage, tombstones included; a test checks it, counting one send per file part. Two things are beyond the reach of the settings. R2 bills what goes over 10 GB stored, even on the free plan. And the whole account gets 100,000 requests a day, while a text takes about fifteen, from creation to opening. Once those requests are used up, by success or by a script, the site answers with an error until midnight UTC, openings included, and a secret that expires in the meantime is lost. The paid plan lifts that limit and bills the requests beyond those it includes.

The risks are those of any anonymous drop service. The domain can be used to spread malicious files, since nobody, not even you, can read what is dropped. That is what shut down Firefox Send in 2020. Files are therefore limited to 100 MB (`limits.fileMaxBytes`), enough for a document or an archive, too little to turn the service into a video host. The recipient is warned when a file is of a dangerous type (program, script, document with macros, web page, SVG image), and its name is stripped of the characters that disguise an extension. A reporting address is mandatory (`contact.abuse`): the deployment script refuses open creation without it, and every page shows it. A reported link that has not been used yet can be neutralized by opening it yourself: it is then destroyed, and if it asks for a passphrase, five wrong attempts are enough. Also set a billing alert on the Cloudflare account. To go back, set `creation` to `"private"` and follow the Access step of the README.

## What to check regularly

Every month, review and merge the updates Dependabot proposes, after a green CI, and redeploy. Read the audit logs of the Cloudflare account and of Access: any sign-in or change you do not recognize is an incident. Check that the integrity check still runs (GitHub suspends it after 60 days without activity on a public repository).

Every year, extend the GPG key before it expires, then export its public key again into `.github/deploy-key.asc`: its fingerprint does not change, but its expiry date does. The deployment script gives the command and refuses until the file is up to date. Renew the Cloudflare token before its end date. Move `compatibility_date` forward in `wrangler.jsonc` after reading Cloudflare's changes. Compare the number of PBKDF2 iterations with OWASP's current recommendations. That number is fixed by version 1 of the link format: raising it requires a version 2, with version 1 still readable during the 7 days old links can still be used.

If the integrity check fails, stop using the service until you understand why: either a zone setting rewrites the pages, or someone deployed in your place. If a recipient finds a secret already opened without having opened it, consider the content known to a third party and change it at the source.
