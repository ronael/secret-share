# Security policy

English · [Français](SECURITY.fr.md)

This service is used to send secrets: a vulnerability can expose real passwords or files. Please report it privately, without publishing it.

## Report a vulnerability

Do not open a public issue, discussion or pull request. Use GitHub's private reporting: the repository's “Security” tab, then “Report a vulnerability”. Only the maintainer sees your report. You can write in English or French.

Say what is affected (encryption, Worker, interface, command line tool, deployment), how to reproduce it, what an attacker would gain, and whether real secrets may have been exposed. A proof of concept against your own instance, or locally with `pnpm dev`, is enough: never test on someone else's secrets.

The project is maintained by a volunteer. You will get a first answer as soon as possible, usually within a few days. Once the fix is live, the security advisory is published on GitHub, with your name if you wish.

## What we are looking for

Anything that would let someone read a secret without the link, read a secret more than once, get around the limit on passphrase attempts, create secrets without being allowed to, serve modified code without the integrity check noticing, publish under the name `readonce` a tool that does not come from this repository, or learn more about a secret than what [docs/security.md](docs/security.md) describes.

## What is already known

These limits are documented in [docs/security.md](docs/security.md) and are not vulnerabilities: an infected device sees what it displays; someone who gets the link before the recipient can open it, unless a passphrase was sent separately; someone who can edit your messages can replace a link in them with their own; a weak passphrase can be guessed offline by whoever holds both the link and the ciphertext; Cloudflare sees metadata (IP addresses, times, rounded sizes); whoever controls the Cloudflare account of an instance can serve tampered code there, which the daily check makes visible without preventing it; and whoever controls the npm account can publish a tampered tool, which only someone who checks where the package comes from before installing it will notice.

## Supported versions

Only the `main` branch is maintained, along with the instance built from it.

For the command line tool, only the latest version published on npm gets fixes. A tool that is already installed never updates by itself: `readonce --version` tells you which one you have, and `npm install -g readonce@latest` installs the latest.
