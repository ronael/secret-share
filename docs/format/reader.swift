// A second reader of the format, in another language and with other libraries than the site: CryptoKit for AES-GCM,
// HKDF and HPKE, CommonCrypto for PBKDF2. It was written from docs/format.md alone, before any look at the code of the
// site. Only this came afterwards: the examples added since, the refusal of redirections, and the address `[::1]`.
// M, K, S, V, d and P are the names that page uses.
//
//     swift docs/format/reader.swift check docs/format    reads every example and compares every value
//     swift docs/format/reader.swift open '<link>'        opens a real link, once and for good
//
// What it proves: the page says enough to read what the site sends. Every example gives here the keys, the tokens and
// the contents that it gives on the site, and those the site refuses are refused.
//
// What it does not prove: that the site is safe, or that the pages it serves come from this repository. This program
// only reads, so the page could still lack something for whoever creates. `check` never touches the network: it plays
// the server from what the page says of it, and only `open` meets the real one. Nothing runs this file automatically.
//
// It is an example to read, not a tool to rely on. For macOS 15 or later, without any package.

import CommonCrypto
import CryptoKit
import Foundation

/// What went wrong, in words for whoever runs the program.
struct Failure: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

func need<T>(_ value: T?, _ message: String) throws -> T {
    if let value { return value }
    throw Failure(message)
}

// MARK: - Bytes

/// Swift finds two strings equal when they read the same, whatever their code points. The format is about bytes.
func same(_ a: String, _ b: String) -> Bool { a.utf8.elementsEqual(b.utf8) }

func sha256(_ data: Data) -> Data { Data(SHA256.hash(data: data)) }

/// Numbers are written most significant byte first.
func bytes(_ number: some FixedWidthInteger) -> Data { withUnsafeBytes(of: number.bigEndian) { Data($0) } }
func number(_ bytes: Data) -> Int { bytes.reduce(0) { $0 << 8 | Int($1) } }

func base64url(_ data: Data) -> String {
    data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
}

/// A value has one spelling. Foundation overlooks unused bits, so what was read is written again and compared.
func decode(_ text: String) throws -> Data {
    let standard = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    let padding = String(repeating: "=", count: (4 - text.utf8.count % 4) % 4)
    if let data = Data(base64Encoded: standard + padding), same(base64url(data), text) { return data }
    throw Failure("A value is not in strict base64url.")
}

// MARK: - Links

struct Link {
    let kind, id: String, hasPassphrase: Bool
    let key: Data  // M, the follow token, K or S, depending on the kind

    /// Reads a fragment, without its `#`. Nothing is asked of the site before all of this has passed.
    init(_ fragment: String) throws {
        var parts = fragment.split(separator: ".", omittingEmptySubsequences: false).map(String.init)
        let check = parts.removeLast(), kind = parts.first ?? ""
        guard ["v1", "s1", "d1", "r1"].contains(kind) else { throw Failure("This is not a link of a known version.") }
        let hasPassphrase = kind == "v1" && parts.count == 4 && parts[3] == "p"
        guard same(check, base64url(crc24(parts.joined(separator: ".")))), parts.count == (hasPassphrase ? 4 : 3),
              let id = try? decode(parts[1]), id.count == 16, let key = try? decode(parts[2]), key.count == 32
        else { throw Failure("This link is damaged or incomplete: copy it again, whole.") }
        (self.kind, self.id, self.key, self.hasPassphrase) = (kind, parts[1], key, hasPassphrase)
    }
}

/// The CRC-24 of OpenPGP, RFC 9580 section 6.1.
func crc24(_ text: String) -> Data {
    var crc: UInt32 = 0xB704CE
    for byte in text.utf8 {
        crc ^= UInt32(byte) << 16
        for _ in 0..<8 { crc = crc << 1 ^ (crc & 0x80_0000 == 0 ? 0 : 0x186_4CFB) }
    }
    return bytes(crc).suffix(3)
}

// MARK: - A secret

func hkdf(_ key: Data, _ label: String, _ count: Int = 32) -> Data {
    HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: key), salt: Data(), info: Data(label.utf8),
                           outputByteCount: count).withUnsafeBytes { Data($0) }
}

/// Opens `nonce ‖ ciphertext ‖ tag`, which CryptoKit calls the combined form.
func unseal(_ sealed: Data, _ key: Data, _ label: String) throws -> Data {
    let box = try? AES.GCM.SealedBox(combined: sealed), key = SymmetricKey(data: key), label = Data(label.utf8)
    if let box, let plain = try? AES.GCM.open(box, using: key, authenticating: label) { return plain }
    throw Failure("Decryption failed (\(String(decoding: label, as: UTF8.self))): altered or cut, or another key.")
}

/// What JavaScript's `trim` removes. Foundation's own set of white space has U+0085 and lacks U+FEFF.
let whiteSpace = CharacterSet(charactersIn: "\u{9}"..."\u{D}")
    .union(CharacterSet(charactersIn: "\u{2000}"..."\u{200A}"))
    .union(CharacterSet(charactersIn: "\u{20}\u{A0}\u{1680}\u{2028}\u{2029}\u{202F}\u{205F}\u{3000}\u{FEFF}"))

/// Form C is asked of ICU: `precomposedStringWithCanonicalMapping` gets an accent wrong when it follows a character
/// beyond U+FFFF, and a passphrase in the wrong form costs an attempt.
func normalized(_ passphrase: String) -> String {
    let composed = passphrase.applyingTransform(StringTransform("Any-NFC"), reverse: false)
    return (composed ?? passphrase).trimmingCharacters(in: whiteSpace)
}

func stretch(_ passphrase: String, _ salt: Data) throws -> Data {
    let salt = [UInt8](salt)
    var stretched = [UInt8](repeating: 0, count: 32)
    let status = CCKeyDerivationPBKDF(
        CCPBKDFAlgorithm(kCCPBKDF2), passphrase, passphrase.utf8.count, salt, salt.count,
        CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), 600_000, &stretched, stretched.count)
    if status == kCCSuccess { return Data(stretched) }
    throw Failure("PBKDF2 failed with status \(status).")
}

struct Keys {
    let openToken, text, file: Data

    init(master: Data, passphrase: String? = nil) throws {
        var ikm = master
        if let passphrase = passphrase.map(normalized) {
            ikm += try stretch(passphrase, hkdf(master, "secret-share/v1/passphrase-salt", 16))
        }
        openToken = hkdf(ikm, "secret-share/v1/open-token")
        text = hkdf(ikm, "secret-share/v1/text-key")
        file = hkdf(ikm, "secret-share/v1/file-key")
    }
}

/// Returns the text as its exact bytes, once they are known to be UTF-8.
func openText(_ sealed: Data, _ key: Data) throws -> Data {
    guard sealed.count == 65_564 else { throw Failure("The text is not 65,564 bytes long once encrypted.") }
    let frame = try unseal(sealed, key, "secret-share/v1/text"), length = number(frame.prefix(4))
    guard length <= frame.count - 4 else { throw Failure("The length of the text goes past its frame.") }
    let text = frame.dropFirst(4).prefix(length)
    guard String(validating: text, as: UTF8.self) != nil else { throw Failure("The text is not valid UTF-8.") }
    return text
}

struct Header: Decodable { let name, type: String, size: Int }

/// Nothing is handed over before every record has passed: only the last one tells a whole file from a cut one.
func openFile(_ sealed: Data, _ key: Data) throws -> (header: Header, content: Data) {
    let count = sealed.count / 65_552
    guard count > 0, sealed.count == count * 65_552 else { throw Failure("The file is not made of whole records.") }
    var stream = Data(capacity: count * 65_536)
    for i in 0..<count {
        let nonce = Data(count: 3) + bytes(UInt64(i)) + Data([i == count - 1 ? 1 : 0])
        stream += try unseal(nonce + sealed.dropFirst(i * 65_552).prefix(65_552), key, "secret-share/v1/file")
    }
    let length = number(stream.prefix(4)), json = stream.dropFirst(4).prefix(length)
    guard length <= 4_096, let header = try? JSONDecoder().decode(Header.self, from: json),
          0...100_000_000 ~= header.size, count == (4 + length + header.size + 65_535) / 65_536
    else { throw Failure("The header of the file cannot be read, or calls for another number of records.") }
    return (header, stream.dropFirst(4 + length).prefix(header.size))
}

/// The characters the page removes from a file name.
let unwanted: [ClosedRange<Unicode.Scalar>] = [
    "\u{0}"..."\u{1F}", "\u{7F}"..."\u{9F}", "\u{61C}"..."\u{61C}", "\u{200B}"..."\u{200B}", "\u{200E}"..."\u{200F}",
    "\u{202A}"..."\u{202E}", "\u{2060}"..."\u{2060}", "\u{2066}"..."\u{2069}", "\u{FEFF}"..."\u{FEFF}",
]

/// Of a path, the last component is kept. This works on scalars: a slash that carries an accent is another character
/// for Swift, and still a slash for the disk.
func cleanName(_ name: String) -> String {
    var scalars = Array(name.unicodeScalars.split { $0 == "/" || $0 == "\\" }.last ?? [])
    scalars.removeAll { scalar in unwanted.contains { $0 ~= scalar } }
    while let last = scalars.last, last == "." || whiteSpace.contains(last) { scalars.removeLast() }
    return scalars.map(String.init).joined()
}

// MARK: - A request for a secret

func requestKey(_ publicKey: Data) -> Data { sha256(Data("secret-share/request/v1/link-key".utf8) + publicKey) }

/// Gives P to whoever answers. A key that K does not stand for is somebody else's, who would read the answer.
func openInvitation(_ sealed: Data, _ K: Data) throws -> Data {
    let P = try unseal(sealed, hkdf(K, "secret-share/request/v1/invitation-key"), "secret-share/request/v1/invitation")
    if requestKey(P) == K { return P }
    throw Failure("The key in the invitation is not the one the link announces.")
}

func openKeyring(_ sealed: Data, _ S: Data) throws -> P256.KeyAgreement.PrivateKey {
    let pair = try unseal(sealed, hkdf(S, "secret-share/request/v1/keyring-key"), "secret-share/request/v1/keyring")
    if let d = try? P256.KeyAgreement.PrivateKey(rawRepresentation: pair.prefix(32)),
       d.publicKey.x963Representation == pair.dropFirst(32) { return d }
    throw Failure("The keyring does not hold a pair of keys.")
}

/// Gives S back to whoever kept a passkey rather than the `r1` link.
func openSpare(_ sealed: Data, passkey V: Data, _ K: Data) throws -> Data {
    try unseal(sealed, hkdf(K + V, "secret-share/request/v1/passkey-key"), "secret-share/request/v1/passkey-spare")
}

/// The same with a passphrase, and the token against which the server hands that copy over.
func openSpare(_ sealed: Data, passphrase: String, _ K: Data) throws -> (S: Data, token: Data) {
    let salt = hkdf(K, "secret-share/request/v1/passphrase-salt", 16), ikm = K + (try stretch(passphrase, salt))
    let key = hkdf(ikm, "secret-share/request/v1/passphrase-key")
    return (try unseal(sealed, key, "secret-share/request/v1/passphrase-spare"),
            hkdf(ikm, "secret-share/request/v1/passphrase-token"))
}

/// The answer was written by a stranger: nothing but the plain link of a secret comes out of here.
func openAnswer(_ answer: Data, _ d: P256.KeyAgreement.PrivateKey, id: String) throws -> String {
    let K = SymmetricKey(data: requestKey(d.publicKey.x963Representation))
    var recipient = try? HPKE.Recipient(
        privateKey: d, ciphersuite: .P256_SHA256_AES_GCM_256, info: Data("secret-share/request/v1/answer".utf8),
        encapsulatedKey: answer.prefix(65), presharedKey: K, presharedKeyIdentifier: Data(id.utf8))
    let plain = try? recipient?.open(answer.dropFirst(65))
    let fragment = String(decoding: try need(plain, "The answer does not decrypt: it was altered."), as: UTF8.self)
    let link = try Link(fragment)
    if link.kind == "v1", !link.hasPassphrase { return fragment }
    throw Failure("The answer is not the plain link of a secret.")
}

// MARK: - Opening through the site

struct Secret { let name: String?, content: Data }  // a text has no name
struct Reply { let status: Int, body: Data; var retryAfter: String? }
struct Refusal: LocalizedError { let answer: Answer?, errorDescription: String? }

/// The fields this program reads in the answers of the site. Which ones are there depends on the request.
struct Answer: Decodable { let kind, ciphertext, error, reason: String?, attemptsLeft: Int? }

/// Cuts a link into the address of the site, which is also its origin, and what opens the secret. HTTPS is a must,
/// except for a copy of the site on this machine.
func cut(_ link: String) throws -> (address: String, link: Link) {
    let parts = link.trimmingCharacters(in: whiteSpace).components(separatedBy: "/#"), address = parts[0].lowercased()
    let pattern = #"^(https://[a-z0-9.-]+|http://(localhost|127\.0\.0\.1|\[::1\]))(:[0-9]+)?\z"#
    guard parts.count == 2, address.range(of: pattern, options: .regularExpression) != nil
    else { throw Failure("A link is the https address of a site, then /# and what follows.") }
    let link = try Link(parts[1])
    if link.kind == "v1" { return (address, link) }
    throw Failure("This link does not open a secret.")
}

/// One secret on one site. `send` is all that touches the network and `ask` all that reads the terminal, so that
/// `check` runs the rest with its own.
struct Site {
    let address: String, link: Link
    let send: (URLRequest) async throws -> Reply
    let ask: (String) throws -> String

    /// Opens the secret, hands it to `deliver`, and only then tells the site, which erases its copy at once.
    func open(deliver: (Secret) throws -> Void) async throws {
        let reader = base64url(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) })
        var prompt = "Passphrase: ", refused: Set<Data> = []
        while true {
            let passphrase = link.hasPassphrase ? try ask(prompt) : nil
            // The fifth wrong token erases the secret, so nothing is sent that is known to be wrong.
            if let passphrase, normalized(passphrase).isEmpty { continue }
            let keys = try Keys(master: link.key, passphrase: passphrase)
            if refused.contains(keys.openToken) { prompt = "This one was already refused. Passphrase: "; continue }
            let secret: Secret
            do { secret = try await insist { try await receive(keys, reader) } }
            catch let refusal as Refusal where link.hasPassphrase && refusal.answer?.error == "bad-token" {
                guard let left = refusal.answer?.attemptsLeft, left > 0 else { throw refusal }
                refused.insert(keys.openToken)
                prompt = "Wrong passphrase. Attempts left before the secret is erased: \(left). Passphrase: "
                continue
            }
            try await insist { try deliver(secret) }
            _ = try await insist { try await call("POST", "/api/received", ["readerToken": reader]) }
            return
        }
    }

    func receive(_ keys: Keys, _ reader: String) async throws -> Secret {
        let fields = ["token": base64url(keys.openToken), "readerToken": reader]
        let opened = try await call("POST", "/api/open", fields).answer
        if let text = opened?.ciphertext { return Secret(name: nil, content: try openText(decode(text), keys.text)) }
        guard opened?.kind == "file" else { throw Failure("The site gave neither a text nor a file.") }
        let file = try openFile(await call("GET", "/api/download", bearer: reader).body, keys.file)
        return Secret(name: cleanName(file.header.name), content: file.content)
    }

    /// Repeats a step for as long as it fails and the person wants to go on. Once a secret is opened, only the reader
    /// token held by this run can ask for it again: giving up at the first cut would lose it.
    func insist<T>(_ step: () async throws -> T) async throws -> T {
        while true {
            do { return try await step() } catch {
                let code = (error as? Refusal)?.answer?.error
                let question = "\(error.localizedDescription) Return to try again, Ctrl-C to give up: "
                guard [nil, "rate-limited", "daily-limit", "unavailable"].contains(code), (try? ask(question)) != nil
                else { throw error }
            }
        }
    }

    func call(_ method: String, _ path: String, _ fields: [String: String]? = nil,
              bearer: String? = nil) async throws -> (answer: Answer?, body: Data) {
        var request = URLRequest(url: try need(URL(string: address + path), "The address of the site cannot be used."))
        request.httpMethod = method
        request.httpBody = try fields.map { try JSONEncoder().encode($0) }
        request.setValue(link.id, forHTTPHeaderField: "Secret-Id")
        request.setValue(fields == nil ? nil : "application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(method == "GET" ? nil : address, forHTTPHeaderField: "Origin")
        request.setValue(bearer.map { "Bearer \($0)" }, forHTTPHeaderField: "Authorization")
        let reply = try await send(request), answer = try? JSONDecoder().decode(Answer.self, from: reply.body)
        if 200..<300 ~= reply.status { return (answer, reply.body) }
        let left = answer?.attemptsLeft.map { "attempts left: \($0)" }
        let wait = reply.retryAfter.map { "Retry-After: \($0)" }
        let details = [answer?.error ?? "status \(reply.status)", answer?.reason, left, wait].compactMap { $0 }
        throw Refusal(answer: answer, errorDescription: "The site refused: \(details.joined(separator: ", ")).")
    }
}

/// The API never redirects, and a token must not follow one elsewhere.
final class StayHere: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest) async -> URLRequest? { nil }
}

/// The only function `check` does not run, with the prompt on the terminal. An ephemeral session keeps no cache and no
/// cookie on the disk.
func overNetwork(_ request: URLRequest) async throws -> Reply {
    let (body, response) = try await URLSession(configuration: .ephemeral).data(for: request, delegate: StayHere())
    let http = try need(response as? HTTPURLResponse, "The site did not answer over HTTP.")
    return Reply(status: http.statusCode, body: body, retryAfter: http.value(forHTTPHeaderField: "Retry-After"))
}

// MARK: - The terminal and the disk

/// Control characters drive a terminal, and a stranger can put some in a text: they are spelled out.
func printable(_ text: String) -> String {
    let isSafe = { (c: Unicode.Scalar) in c.properties.generalCategory != .control || c == "\n" || c == "\t" }
    return text.unicodeScalars.map { isSafe($0) ? String($0) : $0.escaped(asASCII: true) }.joined()
}

/// Asks on the terminal itself, without echo, even if the input or the output goes elsewhere.
func askOnTerminal(_ prompt: String) throws -> String {
    var line = [CChar](repeating: 0, count: 4_096)  // more than a terminal takes in one line: nothing is cut
    let typed = readpassphrase(printable(prompt), &line, line.count, RPP_REQUIRE_TTY)
    guard typed != nil else { throw Failure("There is no terminal to ask on.") }
    return try need(String(validating: line.prefix { $0 != 0 }, as: UTF8.self), "What was typed is not valid UTF-8.")
}

/// Creates a file that was not there, for its owner only, and returns its name. O_EXCL refuses whatever already has the
/// name, a symbolic link included; the next names also serve when the disk refuses this one, too long for instance.
func save(_ content: Data, as name: String, in folder: String) throws -> String {
    // A leading dot hides a file, or makes it the settings of a program: a shell runs `.zshenv` from the home folder.
    let name = name.isEmpty ? "file" : name.utf8.first == UInt8(ascii: ".") ? "_" + name : name
    for free in [name] + (2...99).map({ "\($0)-\(name)" }) + (1...99).map({ "file-\($0)" }) {
        let path = folder + "/" + free, descriptor = Darwin.open(path, O_WRONLY | O_CREAT | O_EXCL, 0o600)
        if descriptor < 0 { continue }
        let file = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        do { try file.write(contentsOf: content); try file.synchronize() } catch { unlink(path); throw error }
        return free
    }
    throw Failure("No file can be created here: \(String(cString: strerror(errno))).")
}

/// Puts a file on the disk, and returns what to print: the name it got, or the text. A pipe gets the exact bytes, a
/// terminal what it can show without harm.
func deliver(_ secret: Secret, in folder: String, onTerminal: Bool) throws -> Data {
    if let name = secret.name { return Data("Saved as \(try save(secret.content, as: name, in: folder))\n".utf8) }
    return onTerminal ? Data((printable(String(decoding: secret.content, as: UTF8.self)) + "\n").utf8) : secret.content
}

// MARK: - The examples

/// Runs the command `open` on an example and returns what happened, in order. The site is played from the page: a wrong
/// token is refused, one reader is served, and here the first download is cut.
func rehearse(_ fragment: String, id: String, tokenHash: String, _ sealed: Data, typed: [String],
              in folder: String) async -> [String] {
    var journal: [String] = [], typed = typed[...], readers: Set<String> = []
    func send(_ request: URLRequest) throws -> Reply {
        let header = request.value(forHTTPHeaderField:)
        let call = [request.httpMethod, request.url?.path, header("Origin")].compactMap { $0 }.joined(separator: " ")
        let isFirst = !journal.contains(call)
        journal.append(call)
        let fields = try request.httpBody.map { try JSONDecoder().decode([String: String].self, from: $0) } ?? [:]
        readers.insert(fields["readerToken"] ?? String(header("Authorization")?.dropFirst("Bearer ".count) ?? ""))
        guard header("Secret-Id") == id, readers.count == 1 else { throw Failure("Wrong id or reader token.") }
        if let token = fields["token"], try base64url(sha256(decode(token))) != tokenHash {
            return Reply(status: 403, body: Data(#"{"error":"bad-token","attemptsLeft":4}"#.utf8))
        }
        if request.httpMethod == "GET" {
            if isFirst { throw URLError(.networkConnectionLost) }
            return Reply(status: 200, body: sealed)
        }
        let text = #"{"kind":"text","ciphertext":"\#(base64url(sealed))"}"#
        return Reply(status: 200, body: Data((fragment.contains(".p.") ? text : #"{"kind":"file"}"#).utf8))
    }
    do {
        let (address, link) = try cut("https://site.example/#" + fragment)
        let site = Site(address: address, link: link, send: send) { _ in try need(typed.popFirst(), "Nobody answers.") }
        try await site.open { secret in
            journal.append(String(decoding: try deliver(secret, in: folder, onTerminal: false), as: UTF8.self))
        }
    } catch { journal.append(error.localizedDescription) }
    return journal
}

/// Encrypts what the site would not have written, to see it refused. The nonce is random for a text, set for a record.
func seal(_ plain: Data, _ key: Data, _ label: String, nonce: Data? = nil) throws -> Data {
    let nonce = try nonce.map { try AES.GCM.Nonce(data: $0) }, key = SymmetricKey(data: key), label = Data(label.utf8)
    return try need(AES.GCM.seal(plain, using: key, nonce: nonce, authenticating: label).combined, "No tag.")
}

func sealFile(_ stream: Data, _ key: Data) throws -> Data {
    let count = stream.count / 65_536
    return try (0..<count).reduce(into: Data()) { sealed, i in
        let nonce = Data(count: 3) + bytes(UInt64(i)) + Data([i == count - 1 ? 1 : 0])
        let record = stream.dropFirst(i * 65_536).prefix(65_536)
        sealed += try seal(record, key, "secret-share/v1/file", nonce: nonce).dropFirst(12)
    }
}

/// `u32(length) ‖ start`, then zeros to fill the records.
func frame(_ length: Int, _ start: Data, records: Int = 1) -> Data {
    let written = bytes(UInt32(length)) + start
    return written + Data(count: records * 65_536 - written.count)
}

/// What vectors.json holds. JSONSerialization would drop a U+FEFF from the start of a text; JSONDecoder keeps it.
enum JSON: Decodable {
    case text(String), number(Int), list([JSON]), members([String: JSON])

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        let simple = (try? .text(value.decode(String.self))) ?? (try? .number(value.decode(Int.self)))
            ?? (try? JSON.list(value.decode([JSON].self)))
        self = try simple ?? .members(value.decode([String: JSON].self))
    }
    subscript(name: String) -> JSON? { if case .members(let members) = self { members[name] } else { nil } }
    var string: String? { if case .text(let text) = self { text } else { number.map(String.init) } }
    var number: Int? { if case .number(let number) = self { number } else { nil } }
    var list: [JSON]? { if case .list(let list) = self { list } else { nil } }
}

/// Compares every value of vectors.json with what this file finds, one line each, and says whether they all agree.
func check(_ folder: String) async throws -> Bool {
    let folder = URL(fileURLWithPath: folder)
    let examples = try Data(contentsOf: folder.appendingPathComponent("vectors.json"))
    let json = try JSONDecoder().decode(JSON.self, from: examples)
    var total = 0, wrong = 0
    /// The value at a path, `text.openToken` for instance.
    func value(_ path: String, in json: JSON = json) throws -> String {
        let found = path.split(separator: ".").reduce(json as JSON?) { $0?[String($1)] }
        return try need(found?.string, "vectors.json has no \(path).")
    }
    func bytes(_ path: String) throws -> Data { try decode(value(path)) }
    func sealed(_ path: String) throws -> Data { try Data(contentsOf: folder.appendingPathComponent(value(path))) }
    func content(_ name: String) throws -> String {
        String(repeating: try value("\(name).content.line"), count: Int(try value("\(name).content.repeated")) ?? 0)
    }
    func list(_ name: String) throws -> [JSON] { try need(json[name]?.list, "vectors.json has no \(name).") }
    func compare(_ what: String, _ found: String, _ expected: String) {
        let isRight = same(found, expected)
        (total, wrong) = (total + 1, wrong + (isRight ? 0 : 1))
        print(isRight ? "ok     \(what)" : "WRONG  \(what): \(printable(String(found.prefix(200))))")
    }
    /// Runs an example, which gives what it finds under the names of the JSON. A name can come twice, from two sources.
    func example(_ name: String, _ open: () throws -> KeyValuePairs<String, Any>) {
        do {
            for (key, found) in try open() {
                compare("\(name).\(key)", (found as? Data).map(base64url) ?? "\(found)", try value("\(name).\(key)"))
            }
        } catch { compare(name, error.localizedDescription, "") }
    }

    for name in ["text", "emptyText", "windowsText"] {
        example(name) {
            let link = try Link(value("\(name).link"))
            let passphrase = link.hasPassphrase ? try value("\(name).passphrase") : nil
            if let form = passphrase.map(normalized) {
                compare("\(name).normalizedPassphrase", form, try value("\(name).normalizedPassphrase"))
            }
            let keys = try Keys(master: link.key, passphrase: passphrase), token = keys.openToken
            let text = String(decoding: try openText(sealed("\(name).ciphertext"), keys.text), as: UTF8.self)
            return ["id": link.id, "master": link.key, "openToken": token, "openTokenHash": sha256(token),
                    "plaintext": text]
        }
    }
    for name in ["file", "emptyFile", "fullRecordFile"] {
        example(name) {
            let link = try Link(value("\(name).link")), keys = try Keys(master: link.key), token = keys.openToken
            let (header, found) = try openFile(sealed("\(name).ciphertext"), keys.file)
            compare("\(name).content", String(decoding: found, as: UTF8.self), try content(name))
            return ["id": link.id, "master": link.key, "openToken": token, "openTokenHash": sha256(token),
                    "header.name": header.name, "header.type": header.type, "header.size": header.size,
                    "cleanName": cleanName(header.name)]
        }
    }
    for pair in try list("names") {
        let clean = try value("clean", in: pair)
        compare("name: \(printable(clean))", cleanName(try value("received", in: pair)), clean)
    }
    example("follow") {
        let link = try Link(value("follow.link"))
        return ["id": link.id, "token": link.key, "tokenHash": sha256(link.key)]
    }
    example("request") {
        let asked = try Link(value("request.requestLink")), owner = try Link(value("request.privateLink"))
        let d = try openKeyring(bytes("request.keyring"), owner.key), P = d.publicKey.x963Representation
        let answerToken = hkdf(asked.key, "secret-share/request/v1/answer-token")
        let ownerToken = hkdf(owner.key, "secret-share/request/v1/owner-token")
        return ["id": asked.id, "id": owner.id, "requestKey": asked.key, "ownerKey": owner.key,
                "publicKey": try openInvitation(bytes("request.invitation"), asked.key),
                "privateKey": d.rawRepresentation, "publicKey": P, "requestKey": requestKey(P),
                "answerToken": answerToken, "answerHash": sha256(answerToken),
                "ownerToken": ownerToken, "ownerHash": sha256(ownerToken),
                "answeredLink": try openAnswer(bytes("request.answer"), d, id: owner.id)]
    }
    example("request") {
        let K = try Link(value("request.requestLink")).key, passphrase = normalized(try value("request.passphrase"))
        let spare = try openSpare(bytes("request.passphraseSpareKey"), passphrase: passphrase, K)
        return ["normalizedPassphrase": passphrase, "passphraseToken": spare.token,
                "passphraseHash": sha256(spare.token), "ownerKey": spare.S,
                "ownerKey": try openSpare(bytes("request.passkeySpareKey"), passkey: bytes("request.passkeyValue"), K)]
    }
    func refuse(_ why: String, _ read: () throws -> Any) {
        compare("refused: \(why)", (try? read()) == nil ? "refused" : "accepted", "refused")
    }
    for link in try list("refusedLinks").compactMap(\.string) { refuse("…\(link.suffix(8))") { try Link(link) } }
    for entry in try list("refusedLinksWithGoodCheck") {
        let link = try value("link", in: entry), check = String(link.split(separator: ".").last ?? "")
        compare("its check is right", base64url(crc24(String(link.dropLast(check.count + 1)))), check)
        refuse(try value("why", in: entry)) { try Link(link) }
    }
    let records = try sealed("file.ciphertext"), M = try Keys(master: bytes("file.master"))
    for entry in try list("refusedRecords") {
        let order = try need(entry["records"]?.list, "A refused file has no records.").compactMap(\.number)
        let moved = order.map { records.dropFirst($0 * 65_552).prefix(65_552) }.reduce(Data(), +)
        refuse(try value("why", in: entry)) { try openFile(moved, M.file) }
    }
    // First, something sound: without it, the refusals that follow could come from what is badly encrypted here.
    func readText(_ length: Int, _ start: Data) throws -> Data {
        try openText(seal(frame(length, start), M.text, "secret-share/v1/text"), M.text)
    }
    func readFile(_ length: Int, _ start: String, records: Int) throws -> Data {
        try openFile(sealFile(frame(length, Data(start.utf8), records: records), M.file), M.file).content
    }
    let header = #"{"name":"a","type":"b","size":4,"later":true}"#, code = Data("4721".utf8)
    compare("a sound text", base64url(try readText(4, code)), base64url(code))
    compare("a sound file", base64url(try readFile(header.count, header + "4721", records: 1)), base64url(code))
    for entry in try list("refusedTexts") {
        let length = try need(entry["length"]?.number, "A refused text has no length.")
        let start = try decode(value("bytes", in: entry))
        refuse(try value("why", in: entry)) { try readText(length, start) }
    }
    for entry in try list("refusedFiles") {
        let length = try need(entry["headerLength"]?.number, "A refused file has no headerLength.")
        let count = try need(entry["records"]?.number, "A refused file has no records.")
        let start = try value("header", in: entry)
        refuse(try value("why", in: entry)) { try readFile(length, start, records: count) }
    }

    // The whole way, but for the network: a blank or repeated passphrase costs no attempt, a cut download starts again,
    // a file leaves alone the one that has its name, and the site hears of the reception last.
    let place = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).path
    try FileManager.default.createDirectory(atPath: place, withIntermediateDirectories: false)
    defer { try? FileManager.default.removeItem(atPath: place) }
    let taken = try save(Data(), as: value("file.cleanName"), in: place), saved = "2-" + taken
    let open = "POST /api/open https://site.example", received = "POST /api/received https://site.example"
    let get = "GET /api/download", passphrases = ["  ", "wrong", "wrong", try value("text.passphrase")]
    let runs = [("text", passphrases, [open, open, try value("text.plaintext"), received]),
                ("file", [""], [open, get, open, get, "Saved as \(saved)\n", received])]
    for (name, typed, expected) in runs {
        let run = try await rehearse(
            value("\(name).link"), id: value("\(name).id"), tokenHash: value("\(name).openTokenHash"),
            sealed("\(name).ciphertext"), typed: typed, in: place)
        compare("opening the \(name)", run.joined(separator: ", "), expected.joined(separator: ", "))
    }
    let onDisk = try? String(contentsOfFile: place + "/" + saved, encoding: .utf8)
    compare("the saved file", onDisk ?? "none", try content("file"))
    print("\(total) checks, \(wrong) wrong")
    return wrong == 0
}

// MARK: - The command line

do {
    let arguments = CommandLine.arguments.dropFirst()
    switch (arguments.first, arguments.last, arguments.count) {
    case ("check", let folder?, 2): exit(try await check(folder) ? 0 : 1)
    case ("open", let link?, 2):
        let (address, link) = try cut(link), here = FileManager.default.currentDirectoryPath
        try await Site(address: address, link: link, send: overNetwork, ask: askOnTerminal).open { secret in
            let shown = try deliver(secret, in: here, onTerminal: isatty(STDOUT_FILENO) == 1)
            try FileHandle.standardOutput.write(contentsOf: shown)
        }
    default: throw Failure("Usage: swift reader.swift check <folder with vectors.json> | open '<link>'")
    }
} catch {
    FileHandle.standardError.write(Data((printable(error.localizedDescription) + "\n").utf8))
    exit(1)
}
