# The format: links, encryption, and the API

English · [Français](format.fr.md)

This page is enough to write a program that opens what the site sends, or creates what the site opens, without reading the code. Everything here is version 1. It never changes in place: links already sent must keep working, so an incompatible change would announce another version at the start of the link. The header of a file and the answers of the API may gain a member one day: ignore those you do not know.

[`format/vectors.json`](format/vectors.json) holds examples of everything described below, some to open and some to refuse. [`test/node/format.test.ts`](../test/node/format.test.ts) checks that the site opens the first and refuses the others, and [the last section](#the-examples) says how to use them.

## Notation

- `‖` puts bytes one after the other. `u32(n)` and `u64(n)` are unsigned integers of 4 and 8 bytes, most significant byte first.
- Texts are UTF-8. Labels, in quotes, are plain ASCII with no terminating byte.
- **base64url** is that of RFC 4648, section 5, without padding. A value has a single spelling: refuse a character outside the alphabet, a `=`, or unused bits that are not zero.
- `HKDF(key, label, n)` is HKDF-SHA-256 (RFC 5869) with an empty salt and the label as `info`, giving `n` bytes.
- `SEAL(key, label, plain)` is `iv ‖ AES-256-GCM(key, iv, plain)`, with 12 random bytes for `iv`, the label as additional authenticated data, and the 16-byte tag at the end.

## Links

A link is the address of the site (`https://`, the host, and the port if there is one), then `/#`, then a fragment, which browsers never send. There are four kinds.

| Fragment | Who holds it | What it allows |
| --- | --- | --- |
| `v1.<id>.<M>.<check>` or `v1.<id>.<M>.p.<check>` | the recipient | open the secret; `.p` says that a passphrase is also needed |
| `s1.<id>.<token>.<check>` | whoever sent it | know what became of the secret, or erase it before it is read |
| `d1.<id>.<K>.<check>` | whoever is asked | answer a request for a secret |
| `r1.<id>.<S>.<check>` | whoever asked | read the answer, or cancel the request |

The values of a fragment are in base64url. `id` is 16 random bytes drawn by the server (22 characters). `M`, `token`, `K` and `S` are 32 bytes (43 characters).

`check` is the CRC-24 of OpenPGP (RFC 9580, section 6.1: initial value `0xB704CE`, generator `0x1864CFB`, top bit included), computed on the characters of the fragment before its last dot, so on neither the address nor the `#`. It is written as three bytes, most significant first: four characters. A reader must verify it, and refuse the link, **before asking the server anything**: each wrong token counts as an attempt, and the fifth erases the secret.

A reader must also refuse, even when `check` is right, anything that is not exactly one of these shapes: a version, a letter or a flag it does not know, an `id` that is not 16 bytes, a key that is not 32. It never guesses.

Around a link that was pasted, a program may drop white space, quotes and angle brackets, and read `%23` as the `#` that some software rewrites this way. It must refuse `http://`, except for the computer it runs on (`localhost`, `127.0.0.1`, `[::1]`).

## A secret

`M` is 32 random bytes, drawn by the browser of whoever creates the secret, and never sent. Everything comes from it. Draw it again for every secret, and for every upload started over: the nonces of a file are not random, so the same `M` over other bytes would let the server learn about both contents, and forge records.

### Passphrase

If there is one, it is put in Unicode normalization form C, then stripped of the white space at both ends: the characters that JavaScript's `trim` removes, namely U+0009 to U+000D, U+0020, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF. If nothing is left, it is not a passphrase: refuse it on creation, and on opening before asking the server anything. Then:

```text
salt      = HKDF(M, "secret-share/v1/passphrase-salt", 16)
stretched = PBKDF2-HMAC-SHA-256(passphrase, salt, 600,000 iterations, 32 bytes)
ikm       = M ‖ stretched
```

Without a passphrase, `ikm = M`.

### Keys

```text
openToken = HKDF(ikm, "secret-share/v1/open-token", 32)
textKey   = HKDF(ikm, "secret-share/v1/text-key", 32)
fileKey   = HKDF(ikm, "secret-share/v1/file-key", 32)
```

The server receives `SHA-256(openToken)` on creation, and `openToken` only on opening. It cannot go back to `M` or to the keys.

### Text

At most 64,000 bytes, possibly none. It is framed, then padded with zeros up to 65,536 bytes, so that every text has the same size once encrypted: 65,564 bytes.

```text
SEAL(textKey, "secret-share/v1/text", u32(length) ‖ text ‖ zeros)
```

A reader must refuse any other size, a length that goes past the frame (more than 65,532), and invalid UTF-8. The limit of 64,000 is for whoever writes, not for whoever reads. The text comes back exactly as it was written, with its line ends and a leading U+FEFF if there is one. What follows it is not looked at.

### File

At most 100,000,000 bytes, possibly none. The plain stream is cut into records of 65,536 bytes, the last one padded with zeros:

```text
stream = u32(header length) ‖ header ‖ content ‖ zeros
header = {"name":"report.pdf","type":"application/pdf","size":12345}     JSON, at most 4,096 bytes
```

The header is a JSON object with three members, each written once: two texts, `name` and `type`, which may be empty, and `size`, the number of bytes of the content, a whole number from 0 to 100,000,000. A reader must refuse a header of more than 4,096 bytes, or one that lacks any of the three. A name can hold half a character, a cut emoji for instance: write U+FFFD in its place, or a strict reader would refuse the whole header.

Each record is encrypted on its own, and the results follow one another: 65,552 bytes per record, at least one record.

```text
record i = AES-256-GCM(fileKey, nonce, plain record), additional data "secret-share/v1/file"
nonce    = 3 zero bytes ‖ u64(i) ‖ 0x01 for the last record, 0x00 for the others
```

`i` starts at 0. A reader must check that the number of records is `ceil((4 + header length + size) / 65,536)`, with the `size` written in the header. The content is the `size` bytes that follow the header; the rest is not looked at. The flag on the last record makes a truncated file fail, but only once that record is reached: until then, the file must not be opened, nor given its final name.

`name` and `type` were written by a stranger. The site removes from the name the characters that hide or move the others (U+0000 to U+001F, U+007F to U+009F, U+061C, U+200B, U+200E, U+200F, U+202A to U+202E, U+2060, U+2066 to U+2069 and U+FEFF), then the dots and white space at the end, in whatever order they come: browsers drop them when saving, and `invoice.exe.` would become `invoice.exe` again. A program that writes to the disk must do the same, and more: let nothing in the name lead to another folder (`/`, `\`), change a leading dot (a shell runs `.zshenv` by itself), choose another name if nothing is left or if the system reserves it (`CON` on Windows), and never replace a file that is already there. A page must never display the content under this `type` at its own address: the site always offers it as `application/octet-stream`.

## Following a secret

The token of an `s1` link is 32 random bytes, unrelated to `M`. The server receives its SHA-256 on creation, and the token itself only to erase the secret. To know what became of it, `id` is enough.

## A request for a secret

Someone asks, sends a link, and gets back the link of an ordinary secret. Whoever answers creates that secret as usual, without a passphrase, then leaves its link in the request, encrypted for whoever asked.

Whoever asks draws, for this request only, a P-256 key pair and 32 random bytes, `S`. `d` is the private key (32 bytes, most significant first) and `P` the public key, uncompressed (65 bytes, starting with `0x04`).

```text
K           = SHA-256("secret-share/request/v1/link-key" ‖ P)
invitation  = SEAL(HKDF(K, "secret-share/request/v1/invitation-key", 32), "secret-share/request/v1/invitation", P)
keyring     = SEAL(HKDF(S, "secret-share/request/v1/keyring-key", 32), "secret-share/request/v1/keyring", d ‖ P)
answerToken = HKDF(K, "secret-share/request/v1/answer-token", 32)
ownerToken  = HKDF(S, "secret-share/request/v1/owner-token", 32)
```

The server receives `invitation` (93 bytes), `keyring` (125 bytes) and the SHA-256 of both tokens. The `d1` link carries `K`, the `r1` link carries `S`. In spite of its name, the public key is not public: `K` is computed from `P`, and whoever has `K` can answer in place of the person who was asked. Never send `P` in clear, nor write it in a log.

**To answer**, decrypt `invitation`, then check that `SHA-256("secret-share/request/v1/link-key" ‖ P)` is `K` and that `P` is a point of the curve, and stop otherwise: someone else would read the answer. Then encrypt the 74 characters of the fragment of the secret (`v1.<id>.<M>.<check>`, without `#`) for the key `P` with HPKE (RFC 9180), in a single message:

```text
mode    PSK (0x01)
suite   DHKEM(P-256, HKDF-SHA256) 0x0010, HKDF-SHA256 0x0001, AES-256-GCM 0x0002
info    "secret-share/request/v1/answer"
psk     K
psk_id  the id of the request, as its 22 characters
aad     empty
answer  = enc ‖ ciphertext                                              155 bytes
```

**To read the answer**, decrypt `keyring` with `S`, compute `K` from `P`, then open `answer` with `d`. What it holds was written by a stranger: accept nothing but a valid `v1` fragment without a passphrase.

### Coming back through the `d1` link

Whoever asks may not keep their `r1` link. They then leave the server one spare copy of `S`, or two: one opens with a passkey, the other with a passphrase they choose, prepared like the one of a secret. Reopening the link they sent is then enough.

```text
with a passkey
spareKey        = SEAL(HKDF(K ‖ V, "secret-share/request/v1/passkey-key", 32), "secret-share/request/v1/passkey-spare", S)

with a passphrase
salt            = HKDF(K, "secret-share/request/v1/passphrase-salt", 16)
stretched       = PBKDF2-HMAC-SHA-256(passphrase, salt, 600,000 iterations, 32 bytes)
spareKey        = SEAL(HKDF(K ‖ stretched, "secret-share/request/v1/passphrase-key", 32), "secret-share/request/v1/passphrase-spare", S)
passphraseToken = HKDF(K ‖ stretched, "secret-share/request/v1/passphrase-token", 32)
```

Each is 60 bytes long. `V` is 32 bytes, drawn at random when the passkey is created: it is the `user.id` of WebAuthn, which the passkey manager keeps with the passkey and gives back in `userHandle`. One passkey serves for all the requests of a person. The server gives the copy for the passkey to whoever has the `id`, since nobody can guess `V`. The one for the passphrase only comes out against `passphraseToken`.

## The API

JSON over HTTPS, on the site's own address. A JSON body needs `Content-Type: application/json` and is at most 262,144 bytes long. In JSON and in headers, bytes are in base64url; encrypted files are sent as raw bytes. As soon as it has an `id`, the secret, or the request, is named by a `Secret-Id: <id>` header, never in the address. Any method other than GET needs an `Origin` header equal to the site's address, without a `/` at the end: browsers set it by themselves, a program must add it. Never follow a redirection: the API makes none, and it would take a token elsewhere.

| Request | Body | Answer |
| --- | --- | --- |
| `POST /api/new/text` | `{tokenHash, followHash?, ttlSeconds, ciphertext}` | 201 `{id, expiresAt}` |
| `POST /api/new/file` | `{tokenHash, followHash?, ttlSeconds, size, partCount}` | 201 `{id}` |
| `PUT /api/new/file/parts/<n>` | the encrypted bytes of part `n` | 204 |
| `POST /api/new/file/complete` | none | 201 `{id, expiresAt}` |
| `GET /api/status` | none | `{state: "sealed", kind, expiresAt, size}` or `{state: "gone", reason?}` |
| `POST /api/open` | `{token: openToken, readerToken}` | `{kind: "text", ciphertext}` or `{kind: "file", size}` |
| `GET /api/download` | none, with `Authorization: Bearer <readerToken>` | the encrypted file, as `application/octet-stream` |
| `POST /api/received` | `{readerToken}` | `{erased}` |
| `POST /api/withdraw` | `{followToken}` | `{state: "gone", reason?}` |
| `POST /api/new/request` | `{ownerHash, answerHash, invitation, keyring}` | 201 `{id, expiresAt}` |
| `GET /api/request/status` | none | `{state: "waiting", expiresAt, invitation}`, `{state: "answered"}` or `{state: "gone", reason?}` |
| `POST /api/request/answer` | `{token: answerToken, answer}` | `{state: "answered"}` or `{state: "gone", reason?}` |
| `POST /api/request/collect` | `{token: ownerToken}` | `{state: "waiting", expiresAt, keyring, pauseSeconds?}`, `{state: "answered", expiresAt, keyring, answer}` or `{state: "gone", reason?}` |
| `POST /api/request/cancel` | `{token: ownerToken}` | `{state: "gone", reason?}`, or `{state: "answered"}` when it is too late |
| `POST /api/request/spare-key` | `{token: ownerToken, kind: "passkey", spareKey}` or `{token: ownerToken, kind: "passphrase", spareKey, tokenHash}` | `{state: "kept"}` or `{state: "gone", reason?}` |
| `POST /api/request/unlock` | `{token: passphraseToken}` | `{state: "unlocked", spareKey}` or `{state: "gone", reason?}` |
| `GET /api/service` | none, and no `Secret-Id` | `{state: "ready"}`, `{state: "limited"}` or `{state: "full"}` |

`tokenHash`, `followHash`, `ownerHash` and `answerHash` are the SHA-256 of `openToken`, of the follow token, of `ownerToken` and of `answerToken`; for `spare-key`, `tokenHash` is the one of `passphraseToken`. `expiresAt` is in milliseconds since 1970. `size` is always the number of encrypted bytes, and `null` for a text.

`service` is about no secret in particular: it says what the site still accepts before midnight UTC. Everything (`ready`), everything but the largest files (`limited`), or nothing new (`full`); what is already waiting opens in all three cases. If it answers `unavailable`, the site is down.

### Creating

`ttlSeconds` is 3600, 86400 or 604800. Use 604800 for the secret that answers a request: it must still be there when the answer is read. Without `followHash`, the secret cannot be withdrawn.

A file is at most 100,032,352 encrypted bytes. It is sent in `partCount` parts of 8,390,656 bytes (128 records), numbered from 1; the last one holds what is left, from 1 to 128 records. Each `PUT` gives the size of its part in `Content-Length`, and needs no token, no more than `complete` does. Parts go in any order, and may be sent again when the connection drops: the same bytes, never encrypted again from a file that may have changed. `complete` then brings the secret into being, and its life starts there; called again after a lost answer, it gives the same one. All of this has 60 minutes from `POST /api/new/file`, and `(partCount + 1) × 5` calls, those that fail and `complete` included. Beyond that, the answer is `gone`.

### Opening

`status` says whether the secret is still there, and costs nothing. To open it, draw 32 random bytes, `readerToken`, and keep them until the end: from the opening on, they alone give access to the content. Any other `readerToken` gets `gone`, with the reason `opened`.

If an answer is lost or the connection drops, call `open` again with the same two tokens, then `download` again. This is not another attempt, and it works for 15 minutes after the first opening, or longer for a large file: the time to download it at 500,000 bits per second, rounded up to the minute, so 27 minutes at most. `download` gives the whole file each time. Compare the number of bytes with `size`: a connection can be cut without an error.

Call `received` only when nothing can be lost anymore: everything is decrypted, and a file is written to the disk without an error. The server then erases the content. `erased` is `true` when it is done, and `false` when the server has yet to do it, which it will by itself. If nobody calls `received`, the content is erased at the end of that time.

A wrong `openToken` gets `bad-token` with `attemptsLeft`: 4, 3, 2, 1, then 0, when the secret is erased. Each one only counts once: sent again with the same `readerToken` after a lost answer, it gets the number of attempts left. Once the secret is opened, they start again from five for the page that opened it, and the last one erases the content: the reason is then `opened`. Without `.p`, a token refused once always will be: do not send it again.

### Following

`withdraw` erases a secret that nobody has opened yet. Its answer says what became of the secret, as that of `status` does: `withdrawn`, or for instance `opened` when it is too late.

### Asking

A request waits for an answer for 7 days, then the answer waits for 7 days to be read. A wrong token costs nothing here, nor does a wrong follow token: `bad-token` then comes without `attemptsLeft`. `unlock` is the only exception.

Only the first answer is kept. The same one, sent again byte for byte, is accepted; another gets `conflict`, and it is best to erase the secret it announced, with `withdraw`, since nobody will read it. `collect` can be called as often as needed, and erases nothing. Space these calls out, though, more and more: the tool starts at five seconds, then leaves a quarter of the time already waited, a minute at most. On a day when the requests Cloudflare allows the service may run out, `pauseSeconds` comes with `waiting`: it is, in seconds, the new limit to these pauses. Read it again in every answer; when it is no longer there, or when your call gets no answer, go back to your own pace. `cancel` ends a request that is still waiting; an answer that is already there stays.

`spare-key` leaves a spare copy, at any time; a new one replaces the one of the same kind, except for the passphrase already there, which keeps its copy and the attempts it has left. A passphrase that comes back after another one also gets back the attempts it had left. While the request is there, `status` and `collect` have two more members if there is any: `passkey`, which is that copy, and `passphrase`, which is `true`. `unlock` gives back the other one. Each wrong token counts there, even the same one sent again after a lost answer: `bad-token` comes with `attemptsLeft`, and at 0 that copy is erased, but not the request. `passphrase` is then `false`, until a copy is left for another passphrase, the same one getting `conflict`, even later: tell the person that theirs no longer opens anything. A request allows 140 copies left and attempts, the right ones included. When too few remain for a passphrase, `spare-key` gets `conflict`; after the last one, `passphrase` is `false`.

### Errors

An error has the body `{error, attemptsLeft?, reason?}`. Go by `error`: two codes can share a status.

| `error` | Status | What happened |
| --- | --- | --- |
| `invalid-request` | 400 | a body, a header or a size is not what this page says; sending it again is no use |
| `unauthorized` | 401 | whoever runs this site has kept creation for themselves |
| `bad-token` | 403 | the token is not the right one |
| `forbidden` | 403 | `Origin` is missing, or is not the site's address |
| `gone` | 404 | the secret, or the upload, is not there or no longer there |
| `not-found` | 404 | the API has no such address |
| `conflict` | 409 | the request already has another answer, or does not accept this spare copy; or a part of the file is missing |
| `too-large` | 413 | the file or the body is too large |
| `rate-limited` | 429 | too many creations in a minute from this internet connection; wait for `Retry-After`, in seconds |
| `line-limit` | 429 | too many creations today from this internet connection, on a day when the site is getting close to what it accepts; wait for `Retry-After`, in seconds, or use another connection |
| `daily-limit` | 503 | the site has reached what it accepts in a day; wait for `Retry-After`, in seconds |
| `unavailable` | 503 | something failed on the server, and nothing was lost: try again a little later |

`status`, `withdraw` and the routes of a request say `gone` in `state`, with status 200; `open`, `download` and the routes of an upload say it as an error. `reason`, for a secret, is `opened`, `expired`, `attempts` (five wrong tokens), `withdrawn` or `unreceived`. The last one is told only to the reader who opened the secret: the time to receive it has passed, and nobody else read it. For a request, it is `cancelled` or `expired`. Without a reason, the server knows nothing about it: the link is wrong, the file never fully arrived, or it all ended more than 30 days ago.

An error that is not JSON does not come from the service but from what stands in front of it, a firewall or an outage. It says nothing about the secret: try again later.

## The examples

The members of `vectors.json` have the names used on this page, except `master` for `M`, `requestKey` for `K`, `ownerKey` for `S`, `privateKey` for `d`, `publicKey` for `P`, `requestLink` for the `d1` link, `privateLink` for the `r1` link and `passkeyValue` for `V`; `passkeySpareKey` and `passphraseSpareKey` are the two spare copies, and `passphraseHash` the SHA-256 of `passphraseToken`. `ciphertext` names the file, next to it, that holds the encrypted bytes.

`text`, `emptyText`, `windowsText`, `file`, `emptyFile`, `fullRecordFile`, `follow` and `request` are to be read. The content of a file is `content.line`, written `content.repeated` times. `windowsText` starts with U+FEFF, which some libraries drop, even from a text in a JSON file: compare bytes. Nothing in an encrypted file is random: with the same `M`, the same content and the same header, written without spaces or escapes, a program that creates must find the same bytes. `names` says what the site keeps of a name.

The others are to be refused. `refusedLinks` are damaged, while `refusedLinksWithGoodCheck` have a right `check` and break another rule. `refusedRecords` lists the records of `file.bin`, the first one being 0, in the order to put them. `refusedTexts` and `refusedFiles` have to be encrypted first, with any `M`: `u32(length) ‖ bytes` padded with zeros to 65,536 bytes, and `u32(headerLength) ‖ header` padded with zeros to fill `records` records.

[`reader.swift`](format/reader.swift) is a second reader, written from this page alone, in another language and with other libraries than the site. It reads all these examples again and refuses those it must. Its header says what that proves, and what it does not.
