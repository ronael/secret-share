# readonce

*[Version française](https://github.com/ronael/secret-share/blob/main/src/cli/README.fr.md)*

`readonce` sends or requests a password, some text or a file from a terminal, through a link that works only once. Your computer encrypts everything before sending it. The key stays in the link, and the server never receives it. This is the command line tool of [readoncesecret.com](https://readoncesecret.com): a link created here opens in any browser, and the other way round.

## Install

```sh
npm install -g readonce
```

It needs Node 22.18 or later. It's a single JavaScript file, with no dependencies. To check first that the package really comes from the public repository, follow [docs/security.md](https://github.com/ronael/secret-share/blob/main/docs/security.md#from-a-terminal).

## Send

```sh
readonce send                              # asks for the text, without showing it
readonce send contract.pdf -e 1h -p        # sends a file, for one hour, with a passphrase
readonce send photos/*.jpg                 # sends several, together in a .zip archive
vault read -field=key db | readonce send   # sends what a command prints
```

The tool sends every file as it is: a photo keeps the place, the date and the device noted in it, whereas the site removes them before sending.

Standard output gets the link and nothing else: on a Mac, `readonce send contract.pdf | pbcopy` copies it. Standard error gets a second link, the status link. Keep that one: `readonce status` uses it to tell whether the secret was opened, and `readonce erase` to erase it before that.

Never type a secret as an argument. It would stay in your terminal's history, and any program on the computer could read it while the command runs. The tool refuses it, as it refuses `--passphrase=…`.

## Open

```sh
readonce open 'https://readoncesecret.com/#v1…'            # shows the text, or saves the file here
readonce open 'https://readoncesecret.com/#v1…' -o .env    # writes it to that file
```

Before opening anything, the tool checks that the secret is still waiting and that there is room to write it. It never replaces a file unless you agree, or add `--force`. It names a received file after the name it was sent with, minus anything that could make it leave the folder. The server erases its copy of a file only once it is on your disk. If the connection drops in the middle, the tool waits and resumes.

Only your account can read the file the tool writes, even when it replaces one that other accounts could read. The tool also refuses to write into a file or a pipe that belongs to another account. If that account is meant to read it, as from a container running as root, give another name, then copy it over: `readonce open '…' -o new && cat new > file && rm new`. Do not send the tool's output straight into that file: the terminal empties it before even knowing whether the link still opens. On Linux or in WSL, a USB stick or a Windows disk does not always keep permissions: the tool then warns you, once the secret is saved. On a Mac, an external disk usually lets every account read it, and the tool cannot tell: save to your home folder instead. On Windows, the tool can neither tell who owns a file nor change its permissions: a new file has those of its folder, and a replaced file keeps its own. There, choose a folder that only you can read, such as your user folder.

## Ask for a secret

```sh
readonce request                      # gives a link to send, and a private link to keep
readonce open '<private link>'        # opens the answer, once it is there
readonce request --wait -o key.txt    # waits for the answer, and writes it to that file
readonce answer '<link received>'     # answers a request, like "send"
```

If someone else has the password you need, send them the link that `readonce request` gives. They open it in their browser, or with `readonce answer`, and put in a text or files, encrypted for you. The link works once, and expires after 7 days. The private link, on standard error, opens the answer. `readonce status` uses it to tell whether the answer is there, and `readonce erase` to cancel the request as long as nobody has answered.

The service does not know who answered: anyone who had the link could. If it's an account number, for instance, call the person to check.

With `--wait`, the command stays open until the answer comes, then opens it like `readonce open`. Standard output is then kept for the answer, and the link to send is shown right away on standard error. Ctrl+C stops the wait without cancelling the request. The tool then gives you the private link, and `readonce open --wait` picks up from there. If you close the window, that link is lost, and the answer with it. The answer opens within a minute of its arrival. On days when the service is very busy, it can take up to an hour, and the tool tells you. To add the answer to a `.env` file without showing it:

```sh
key=$(readonce request --wait -o -) &&
  [ "$key" = "$(printf %s "$key" | tr -cd 'A-Za-z0-9._~+/=:@-')" ] &&
  printf 'API_KEY=%s\n' "$key" >> .env
```

`-o -` asks for the content, even if the person answers with a file. The second line only accepts a key, made of letters, digits and a few symbols. Anyone who has the link can answer, and a line break or a `$(…)` would put another variable, or a command, in `.env`. If the answer holds anything else, nothing is written, and `$key` keeps it.

## Give a key to an agent

An AI agent working in your terminal sometimes needs an API key or a password. If you paste the key into the conversation, it stays there, and goes with it to the company that runs the agent. Have it run `readonce request --wait -o key.txt` instead, and pass on to you the link that appears. You open it in your browser and paste the key there: it arrives encrypted and is written to `key.txt`, which only your account can read (on Windows, that depends on the folder), without being shown in the terminal. In a git repository, pick a file that git ignores.

The key is then not in the conversation, but the agent can still read it in that file, because it has the same rights as you on this computer. Without `-o`, the key goes to standard output, and so into the conversation. Give it a key limited to what it has to do, and revoke it when it is done.

Some agents cannot leave a command running. They can run `readonce request`, give you the first link, then try `readonce open -o key.txt '<private link>'` from time to time: it ends with code 11 as long as you have not answered. The private link is then in the conversation, but it is of no use once the answer has been opened.

## On Windows

PowerShell and the Command Prompt leave `photos/*.jpg` as it is, and the tool finds no file by that name. In PowerShell, make the list first, then pass it with an `@`:

```powershell
$photos = @((Get-ChildItem photos/*.jpg).FullName)
readonce send @photos
```

PowerShell also rewrites what goes through `|` or `>`, and the one that comes with Windows even turns accented letters into question marks. So to send, type the text when the tool asks for it, or give it a file. To receive, save with `-o`.

If PowerShell says that running scripts is disabled, write `readonce.cmd` instead of `readonce`. If a file has `&` in its name, rename it first: Windows would run what follows as another command. In a Git Bash older than Git 2.54, the tool may not see the keyboard: it asks for nothing, and what you type shows on the screen. Update Git, or use PowerShell.

## In a script

`READONCE_PASSPHRASE` gives the passphrase instead of typing it. Do not write it in front of the command yourself, in a terminal: it would stay in its history, whereas `-p` asks for it without showing it. `READONCE_SITE` gives the address of another instance, if you host your own; `--site` does the same for one command. The passphrase in the variable is only sent to that instance: a link with a passphrase that leads elsewhere is refused. The exit code tells what happened:

| Code | Meaning |
| ---: | --- |
| 0 | done |
| 1 | the tool itself crashed |
| 2 | the command is mistyped, or something is missing |
| 3 | the link was already used: someone opened the secret, or answered the request |
| 4 | the secret or the request expired |
| 5 | the secret was erased before being read, by its sender or after five failed attempts, or the request was cancelled |
| 6 | the link or its content is damaged, or the link leads nowhere |
| 7 | the passphrase is wrong, or missing |
| 8 | the server is not responding, or is down |
| 9 | the service refused: too large, or too many secrets at once |
| 10 | a file could not be read or written |
| 11 | nobody has answered the request yet |
| 130 | interrupted with Ctrl+C |

`readonce status` always ends with 0 when the server answered, and prints one word: `waiting`, `opened`, `expired`, `attempts` (erased after too many tries), `withdrawn` (erased by the sender) or `unknown`. For a request, it is `waiting`, `answered`, `cancelled`, `expired` or `unknown`.

A secret is a text or a file, whichever its sender chose. Without `-o`, standard output receives the text, or else the name of the file saved in the current folder. In a script, give `-o -` to get the content either way, or `-o path` to write it there.

## Trust

The tool doesn't collect or keep anything. It only talks to an instance of the service, over HTTPS, either yours or the one a link leads to. If that is not the one it expects, it tells you first. Its source is in the [same repository](https://github.com/ronael/secret-share/tree/main/src/cli) as the site, and it encrypts with the very same code. `readonce --version` gives the commit it was built from: `pnpm build` on that commit gives back the same file, byte for byte. What the service protects against, and what it does not, is written in [docs/security.md](https://github.com/ronael/secret-share/blob/main/docs/security.md).

The tool always checks the instance's certificate, even if the `NODE_TLS_REJECT_UNAUTHORIZED` variable tells Node to accept any. If you host your own with a certificate signed by your own authority, give Node that authority's certificate: `NODE_EXTRA_CA_CERTS=/path/to/authority.pem`.

If your network requires a proxy, tell Node to follow it: `NODE_USE_ENV_PROXY=1`, with the proxy's address in `HTTPS_PROXY`. This takes Node 22.21, or 24.5 and later.

MIT license.
