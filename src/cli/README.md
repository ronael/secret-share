# readonce

*[Version française](https://github.com/ronael/secret-share/blob/main/src/cli/README.fr.md)*

Send or request a password, a text or a file from a terminal, through a link that works only once. Your computer encrypts everything before sending it. The key stays in the link, and the server never receives it. This is the command line tool of [readoncesecret.com](https://readoncesecret.com): a link created here opens in any browser, and the other way round.

It needs Node 22.18 or later, and nothing else: one JavaScript file, no dependency.

## Send

```sh
readonce send                              # asks for the text, without showing it
readonce send contract.pdf -e 1h -p        # sends a file, for one hour, with a passphrase
readonce send photos/*.jpg                 # sends several, together in a .zip archive
vault read -field=key db | readonce send   # sends what a command prints
```

Standard output gets the link and nothing else, so `readonce send contract.pdf | pbcopy` copies it. Standard error gets a second link, the status link. Keep that one: `readonce status` uses it to tell whether the secret was opened, and `readonce erase` to erase it before that.

A secret is never an argument. It would stay in your terminal's history, and any program on the computer could read it while the command runs. The tool refuses it, as it refuses `--passphrase=…`.

## Open

```sh
readonce open 'https://readoncesecret.com/#v1…'            # shows the text, or saves the file here
readonce open 'https://readoncesecret.com/#v1…' -o .env    # writes it to that file
```

Before opening anything, the tool checks that the secret is still waiting and that there is room to write it. It never replaces a file unless you agree, or add `--force`. It names a received file after the name it was sent with, minus anything that could make it leave the folder. The server erases its copy once the file is on your disk. If the connection drops in the middle, the tool waits and resumes.

## Ask for a secret

```sh
readonce request                      # gives a link to send, and a private link to keep
readonce open '<private link>'        # opens the answer, once it is there
readonce request --wait -o key.txt    # waits for the answer, and writes it to that file
readonce answer '<link received>'     # answers a request, like "send"
```

Does someone else have the password you need? Send them the link that `readonce request` gives. They open it in their browser, or with `readonce answer`, and put in a text or files that only you will be able to read. The link works once, and expires after 7 days. The private link, on standard error, opens the answer. `readonce status` uses it to tell whether the answer is there, and `readonce erase` to cancel the request as long as nobody has answered.

The service does not know who answered: anyone who had the link could. For an account number, for instance, check with the person.

With `--wait`, the command stays open until the answer comes, then opens it like `readonce open`. Standard output is then kept for the answer, and the link to send is shown right away on standard error. Ctrl+C stops the wait, not the request: the tool then gives you the private link, and `readonce open --wait` picks up from there. To add the answer to a `.env` file without showing it:

```sh
key=$(readonce request --wait -o -) && printf 'API_KEY=%s\n' "$key" | head -n 1 >> .env
```

`-o -` asks for the content, even if the person answers with a file. `head -n 1` keeps only its first line: the next ones would add other variables.

## Give a key to an agent

An AI agent working in your terminal sometimes needs an API key or a password. Pasted into the conversation, the key stays there, and goes with it to the company that runs the agent. Have it run `readonce request --wait -o key.txt` instead, and pass on to you the link that appears. You open it in your browser and paste the key there: it arrives encrypted and is written to `key.txt`, which only your account can read, without being shown in the terminal. In a git repository, pick a file that git ignores.

This keeps the key out of the conversation, not out of the agent's reach. The agent has the same rights as you on this computer, and can read that file. Without `-o`, the key goes to standard output, and so into the conversation. Give it a key limited to what it has to do, and revoke it when it is done.

Some agents cannot leave a command running. They can run `readonce request`, give you the first link, then try `readonce open -o key.txt '<private link>'` from time to time: it ends with code 11 as long as you have not answered. The private link is then in the conversation, but it is of no use once the answer has been opened.

## In a script

`READONCE_PASSPHRASE` gives the passphrase instead of typing it. `READONCE_SITE` gives the address of another instance, if you host your own; `--site` does the same for one command. The passphrase in the variable is only sent to that instance: a link with a passphrase that leads elsewhere is refused. The exit code tells what happened:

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
| 8 | the server is not responding, or is down |
| 9 | the service refused: too large, or too many secrets at once |
| 10 | a file could not be read or written |
| 11 | nobody has answered the request yet |
| 130 | interrupted with Ctrl+C |

`readonce status` always ends with 0 when the server answered, and prints one word: `waiting`, `opened`, `expired`, `attempts` (erased after too many tries), `withdrawn` or `unknown`. For a request, it is `waiting`, `answered`, `cancelled`, `expired` or `unknown`.

A secret is a text or a file, whichever its sender chose. Without `-o`, standard output receives the text, or else the name of the file saved in the current folder. In a script, give `-o -` to get the content either way, or `-o path` to write it there.

## Trust

The tool collects nothing, keeps nothing, and only talks to an instance of the service, over HTTPS: yours, or the one a link leads to. If that is not the one it expects, it tells you first. Its source is in the [same repository](https://github.com/ronael/secret-share/tree/main/src/cli) as the site, and it encrypts with the very same code. `readonce --version` gives the commit it was built from: `pnpm build` on that commit gives back the same file, byte for byte. What the service protects against, and what it does not, is written in [docs/security.md](https://github.com/ronael/secret-share/blob/main/docs/security.md).

MIT license.
