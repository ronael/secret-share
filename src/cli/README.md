# readonce

*[Version française](https://github.com/ronael/secret-share/blob/main/src/cli/README.fr.md)*

Send a password, a text or a file from a terminal, through a link that opens only once. Your computer encrypts everything before sending it. The key stays in the link, and the server never receives it. This is the command line tool of [readoncesecret.com](https://readoncesecret.com): a link created here opens in any browser, and the other way round.

It needs Node 22.18 or later, and nothing else: one JavaScript file, no dependency.

## Send

```sh
readonce send                              # asks for the text, without showing it
readonce send contract.pdf -e 1h -p        # sends a file, for one hour, with a passphrase
readonce send photos/*.jpg                 # sends several, together in a .zip archive
vault read -field=key db | readonce send   # sends what a command prints
```

Standard output gets the link and nothing else, so `readonce send contract.pdf | pbcopy` copies it. Standard error gets a second link, the status link. Keep that one: `readonce status` uses it to tell whether the secret was opened, and `readonce erase` to erase it before that.

A secret is never an argument. It would stay in your terminal's history, and any program on the computer could read it while the command runs. The tool refuses it, and so does `--passphrase=…`.

## Open

```sh
readonce open 'https://readoncesecret.com/#v1…'            # shows the text, or saves the file here
readonce open 'https://readoncesecret.com/#v1…' -o .env    # writes it to that file
```

Before opening anything, the tool checks that the secret is still waiting and that there is room to write it. It never replaces a file unless you agree, or add `--force`. It names a received file after the name it was sent with, minus anything that could make it leave the folder. The server erases its copy once the file is on your disk. If the connection drops in the middle, the tool waits and resumes.

## In a script

`READONCE_PASSPHRASE` gives the passphrase instead of typing it. `READONCE_SITE` gives the address of another instance, if you host your own; `--site` does the same for one command. The exit code tells what happened:

| Code | Meaning |
| ---: | --- |
| 0 | done |
| 1 | the tool itself crashed |
| 2 | the command is mistyped, or something is missing |
| 3 | the link was already used: someone opened the secret, or answered the request |
| 4 | the secret or the request expired |
| 5 | the secret was erased before being read, by its sender or after five wrong passphrases, or the request was cancelled |
| 6 | the link or its content is damaged, or the link leads nowhere |
| 7 | the passphrase is wrong, or missing |
| 8 | the server is not responding |
| 9 | the service refused: too large, or too many secrets at once |
| 10 | a file could not be read or written |
| 11 | nobody has answered the request yet |
| 130 | interrupted with Ctrl+C |

`readonce status` always ends with 0 when the server answered, and prints one word: `waiting`, `opened`, `expired`, `attempts`, `withdrawn` or `unknown`.

## Trust

The tool collects nothing, keeps nothing, and only talks to the instance you use, over HTTPS. Its source is in the [same repository](https://github.com/ronael/secret-share/tree/main/src/cli) as the site, and it encrypts with the very same code. `readonce --version` gives the commit it was built from: `pnpm build` on that commit gives back the same file, byte for byte. What the service protects against, and what it does not, is written in [docs/security.md](https://github.com/ronael/secret-share/blob/main/docs/security.md).

MIT license.
