# Hosting the service on your own machine

English · [Français](self-hosting.fr.md)

The service also runs without Cloudflare, on a machine of yours, with Docker and no account anywhere. It is the Worker and the encryption of the official site; `src/server` gives them what they expect from Cloudflare, with SQLite and files. Your site carries your name and contacts nobody: it sends no statistics, and does not look for updates.

One rule depends on you alone: never back up its data. Restoring a backup would reopen [secrets that were already read](#do-not-back-up-the-data).

## Try it on your computer

```bash
docker run --rm -p 127.0.0.1:8787:8787 \
  -e SITE_NAME="Trial safe" -e SITE_DOMAIN=localhost \
  -e SITE_OPERATOR="Your name" -e SITE_CONTACT=you@example.com \
  ghcr.io/ronael/secret-share
```

The site opens at <http://localhost:8787>, for this computer only. Ctrl+C stops it, and erases what it was keeping.

## Install it on a server

You need:

- Docker 26 or later, with Compose;
- a domain name used for nothing else, such as `secrets.example.com`, that already points to this machine. Its pages ask browsers to use nothing but HTTPS, for two years, for that name and all its subdomains: so do not give it the whole of `example.com`;
- ports 80 and 443, open and free. If a proxy already uses them, see [below](#with-a-proxy-already-in-place);
- 512 MB of memory, and 2 GB of disk on top of the files you will receive.

On the server, create a folder for the service, and download `compose.yaml` into it:

```bash
mkdir secret-share && cd secret-share
curl -fO https://raw.githubusercontent.com/ronael/secret-share/main/compose.yaml
```

Next to it, write a `.env` file with your values:

```ini
SITE_NAME=The Workshop's Safe
SITE_DOMAIN=secrets.example.com
SITE_OPERATOR=Example Workshop
SITE_CONTACT=contact@example.com
```

Then run:

```bash
docker compose up -d
```

Two containers start, and will come back on their own when the machine restarts: the service, which can reach nobody, and Caddy, the proxy visitors go through, which gets the HTTPS certificate by itself. The service's image comes from GitHub; you can also [check it, or build it yourself](#where-the-image-comes-from).

If the site does not answer, `docker compose logs` says why: a mistyped setting, or a domain name that does not point here yet.

## Update

```bash
curl -fO https://raw.githubusercontent.com/ronael/secret-share/main/compose.yaml
docker compose pull && docker compose up -d
```

The new version downloads while the old one keeps answering, then takes its place. Visitors wait at that moment, without seeing an error; a file being sent goes through to the end, and waiting secrets still open afterwards.

The first line matters too: `compose.yaml` says which version of Caddy to install, and how to set it up. It replaces that file. So your own changes go into `.env`, or into a `compose.override.yaml` next to it.

To go back to an earlier version, add its name to `.env`, for instance `SITE_VERSION=deploy-20270102-0139`, then run `docker compose up -d`. Each version has the name of a [tag of the repository](https://github.com/ronael/secret-share/tags); the one in this example is the first to have an image. Without that line, you follow the updates. `docker image prune` frees the space taken by old versions.

Your site will not tell you about a new version. Subscribe a feed reader to <https://github.com/ronael/secret-share/tags.atom>: every deployment of the official site appears there.

## Where the image comes from

After every deployment of the official site, GitHub builds the image from the public code, checks that it adds nothing but the service and its licenses to the one it starts from, then signs it. With [its command line](https://cli.github.com), version 2.102.0 or newer, and any account, you can make sure of it before installing:

```bash
gh attestation verify oci://ghcr.io/ronael/secret-share:latest --repo ronael/secret-share --signer-workflow ronael/secret-share/.github/workflows/image.yml --source-ref refs/heads/main
```

Would you rather build it yourself? Clone the repository (`git clone https://github.com/ronael/secret-share`) instead of downloading `compose.yaml`. To install, and later for every update, run this in it:

```bash
git pull
docker build --build-arg SOURCE_COMMIT=$(git rev-parse HEAD) --tag ghcr.io/ronael/secret-share . &&
  docker compose up -d
```

Allow 1 GB more of disk. `docker builder prune` frees that space, and the next build will then take longer. `SOURCE_COMMIT` only serves to write the version at the bottom of the pages. As for `docker compose pull`, it would put GitHub's image back in place of yours.

## Settings

These values go into `.env`. After a change, `docker compose up -d` applies them.

| Setting | What it says |
| --- | --- |
| `SITE_NAME` | The site's name, at the top of every page. Forty characters at most. |
| `SITE_DOMAIN` | Its address, without `https://`. The service refuses to answer under another name. |
| `SITE_OPERATOR` | The person or organization that runs it, named in the legal notice. |
| `SITE_CONTACT` | The e-mail address for writing to you and reporting a link. Every visitor sees it. |
| `SITE_LEGAL_URL` | Optional. The address of your own legal notice, which the site's will point to. |
| `CREATION_FROM` | Optional. The networks from which a secret or a request can be created, separated by spaces. |

The MIT license gives you the code, not the name “Read Once Secret” nor its logo, which stand for the official site. So the service refuses that name, and shows a padlock in place of the logo: your visitors then know whose site they are on.

Without `CREATION_FROM`, anyone who can reach your address can create a secret, up to 10 per minute from the same connection. With `CREATION_FROM=192.168.0.0/16 203.0.113.7`, they have to come from that network or that address. The others can still open a link and answer a request; if they try to create one, the page tells them that the site is blocking their connection.

The service accepts up to 20 GB of files per day. It refuses uploads as soon as less than 1 GB is left on the disk, and still gives back what it holds.

## Erase a reported link

```bash
docker compose exec site node main.mjs erase
```

The command asks for the link, then erases the secret or the request without opening it. Paste the link when it asks, never in the command itself: it would stay, with its key, in the terminal's history.

## With a proxy already in place

If an HTTPS proxy already runs on the machine, leave Caddy aside. If it already started here, first run `docker compose down`, which keeps your data. Then, next to `compose.yaml`, write a `compose.override.yaml` file:

```yaml
services:
  site:
    networks: [outside]
    ports: ["127.0.0.1:8787:8787"]
  proxy:
    profiles: [caddy]
```

The commands stay the same, and only the service starts. This port also gives it a route to the outside, which it does not have behind Caddy: it never uses it, but only its code guarantees that. Your proxy has to lead to `http://127.0.0.1:8787`, and:

- pass the `Host` header on as it is;
- add the visitor's address at the end of `X-Forwarded-For`. The service only believes that last address: a visitor can write the others;
- let 10 MB requests through;
- redirect HTTP to HTTPS;
- keep no access log. The site's legal notice says there is none.

`CREATION_FROM` only sets Caddy. Here, it is up to your proxy to refuse `/api/new/` to those who should create nothing, by answering 403. At every update, your visitors will also see its error for a second or two, where Caddy makes them wait.

These three configurations were tried, with a 100 MB file in each direction. With nginx:

```nginx
server {
  listen 80;
  listen [::]:80;
  server_name secrets.example.com;
  access_log off;
  return 301 https://$host$request_uri;
}

server {
  listen 443 ssl;
  listen [::]:443 ssl;
  server_name secrets.example.com;
  ssl_certificate /etc/ssl/secrets/fullchain.pem;
  ssl_certificate_key /etc/ssl/secrets/privkey.pem;
  access_log off;
  client_max_body_size 10m;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_request_buffering off;
  }
}
```

With Apache:

```apache
<VirtualHost *:80>
  ServerName secrets.example.com
  CustomLog /dev/null common
  Redirect permanent / https://secrets.example.com/
</VirtualHost>

<VirtualHost *:443>
  ServerName secrets.example.com
  CustomLog /dev/null common
  SSLEngine on
  SSLCertificateFile /etc/ssl/secrets/fullchain.pem
  SSLCertificateKeyFile /etc/ssl/secrets/privkey.pem

  ProxyPreserveHost On
  ProxyPass / http://127.0.0.1:8787/
</VirtualHost>
```

With Traefik, which keeps no access log by default:

```yaml
http:
  routers:
    secrets:
      rule: Host(`secrets.example.com`)
      entryPoints: [websecure]
      service: secrets
      tls: {}
  services:
    secrets:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:8787
```

## Without Docker

You need Node 24, on Linux or macOS, and pnpm through Corepack (`corepack enable`) to build. Windows was not tried.

```bash
git clone https://github.com/ronael/secret-share && cd secret-share
pnpm install --frozen-lockfile && pnpm build
SITE_NAME="Trial safe" SITE_DOMAIN=localhost \
  SITE_OPERATOR="Your name" SITE_CONTACT=you@example.com pnpm start
```

On a server, `dist/server` is enough: copy it, then run `node main.mjs` under an account used for nothing else. It stops cleanly when systemd, or whatever keeps it running on your side, asks it to. Four more settings:

| Setting | Default | What it says |
| --- | --- | --- |
| `PORT` | `8787` | The port the service listens on. |
| `BIND_ADDRESS` | `127.0.0.1` | The address it listens on: this machine only. |
| `DATA_DIR` | `data` | The data folder, inside the one you start it from. It is created if needed, readable by that account alone. Put it on a disk of the machine, never on a network share. |
| `ADDRESS_HEADER` | none | The header where your proxy writes the visitor's address, usually `X-Forwarded-For`. Only declare it behind a proxy, and then let nobody reach the service without going through it: they would choose their own address. |

A reported link is erased with `node main.mjs erase`, and the same `DATA_DIR`.

## Elsewhere

The image also runs wherever a container keeps a disk: a NAS, Kubernetes, or a platform such as Coolify. This was not tried. It needs its four settings, `ADDRESS_HEADER=X-Forwarded-For`, an HTTPS proxy in front of port 8787, and a volume on `/data`, on a real disk. If that volume is a folder of the machine, give it to account 65532. Never start two on the same data: the second one refuses to start.

Vercel, Netlify and other hosting without a disk will not do.

## Do not back up the data

Restoring a backup gives their content back to the secrets read since: their links would open a second time. Leave the `secret-share_data` volume, or your `DATA_DIR`, out of backups, disk snapshots and virtual machine copies. You lose next to nothing: a secret lives 7 days at most, and nothing else is kept there.

If you do restore a whole machine, delete that data before starting the service again. With Docker, `docker compose down -v` deletes everything, the certificate included.

## What differs from the official site

The encryption and its limits are still those described in [security.md](security.md). What surrounds it changes:

- Nobody checks your pages every day. Someone who takes over the machine can serve a modified page, which would read the secrets created or opened from then on.
- There is no dashboard, so neither figures nor alerts.
- Everything sits on one machine. If it stops, so does the service; if its disk dies, the secrets that were waiting are lost.
- Nothing absorbs a flooding attack, except what you put in front.
- Your site asks search engines not to index it.

If it stops abruptly, even in the middle of a write, the service picks up at the next start without giving anything twice, and what expired in the meantime is erased before the first answer.

The [command line tool](../src/cli/README.md) works with your site too: give it its address with `--site`.

## What stays on the disk

Once a secret is read, its encrypted file is deleted at once. The SQLite database never held more than fingerprints, sizes and dates and, for a secret request, its keys and its answer, encrypted; what it erases is replaced with zeros, but its journal, emptied every hour, can keep a copy until then. It then keeps the secret's address and the reason it ended for 30 days, to be able to tell whoever opens the link again, and each day's totals for 60 days.

Deleting a file does not erase its bytes, though: the disk keeps them until something else takes their place, and on an SSD nobody can promise better. Those bytes are encrypted, and the key is only in the link: reading them would take both the disk and the link. Encrypt the machine's disk, and they can no longer be read once it is removed or sold.
