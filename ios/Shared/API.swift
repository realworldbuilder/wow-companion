import Foundation
import SwiftUI
import ImageIO
import Security

// The altstar server's JSON (server.mjs): /api/characters and /api/character/<key>.
// Everything optional: retail and Forever characters fill different fields.

struct CharacterList: Decodable { let characters: [Summary] }

struct Summary: Decodable, Identifiable, Hashable {
    let key: String
    let name: String
    let realm: String?
    let level: Int?
    let race: String?
    let `class`: String?
    let classFile: String?
    let color: String?
    let spec: String?
    let ilvl: Double?
    let takenAt: Double?
    let portrait: String?
    let line: String?
    let game: String?
    let main: Bool?
    var id: String { key }
}

struct Detail: Decodable {
    let key: String
    let name: String
    let realm: String?
    let level: Int?
    let color: String?
    let spec: String?
    let ilvl: Double?
    let takenAt: Double?
    let portrait: String?
    let cutout: String?          // the figure free of its backdrop, for the hero (server 0.3+)
    let backdrop: String?        // their newest screenshot, behind the hero (server 0.3+)
    let line: String?
    let game: String?
    let model: Model
    let notes: [Note]?
}

struct Note: Decodable, Hashable { let text: String?; let t: Double? }

struct Model: Decodable {
    let character: Char?
    let stats: [String: Num]?
    let gear: [Gear]?
    let journal: [Day]?
    let forever: Forever?
    let progress: Progress?
}

/// A retail character's season (the add-on's Progress.lua); the Week tab shows all of it.
struct Progress: Decodable {
    let xp: Double?
    let xpMax: Double?
    let maxLevel: Int?
    let money: Double?
    let zone: String?
    let hearth: String?
}

struct Char: Decodable { let faction: String?; let guild: String?; let title: String?; let played: Double? }

struct Gear: Decodable, Identifiable, Hashable {
    let slot: String?
    let slotName: String?
    let itemId: Int?
    let name: String?
    let ilvl: Int?
    let quality: String?
    var id: String { (slot ?? "") + String(itemId ?? 0) }
}

struct Day: Decodable, Hashable { let day: String; let entries: [Entry] }

struct Entry: Decodable, Hashable {
    let title: String?
    let text: String?
    let icon: String?
    let kind: String?
    let time: String?
    let zone: String?
    let speaker: String?
    let quote: Bool?
}

struct Forever: Decodable {
    let displayName: String?
    let xp: Double?
    let xpMax: Double?
    let money: Double?
    let zone: String?
    let subzone: String?
    let hearth: String?
    let professions: [Profession]?
    let day: Today?
    let plan: Plan?
    struct Profession: Decodable, Hashable { let name: String; let rank: Int?; let max: Int? }
    struct Today: Decodable { let seconds: Double?; let xp: Double?; let kills: Int?; let deaths: Int?; let turnedIn: Int? }
    struct Plan: Decodable { let title: String? }
}

/// A number that may arrive as a string.
struct Num: Decodable, Hashable {
    let value: Double
    init(from d: Decoder) throws {
        let c = try d.singleValueContainer()
        if let v = try? c.decode(Double.self) { value = v }
        else if let s = try? c.decode(String.self), let v = Double(s) { value = v }
        else { value = 0 }
    }
}

// MARK: - The server

enum Server {
    static let hostKey = "companionHost"
    /// Settings in the app win; otherwise the address built in (Signing.xcconfig COMPANION_HOST).
    static var host: String {
        if Pairing.token != nil { return hub }
        let own = ownHost
        return own.isEmpty ? builtIn : own
    }
    static var builtIn: String { (Bundle.main.object(forInfoDictionaryKey: "CompanionHost") as? String) ?? "" }
    /// The player's own computer, as typed on this phone. Kept twice: the keychain copy is the one the widgets can read.
    static var ownHost: String {
        get { UserDefaults.standard.string(forKey: hostKey)?.nilIfEmpty ?? Vault.read("host") ?? "" }
        set {
            let h = newValue.trimmingCharacters(in: .whitespacesAndNewlines)
            UserDefaults.standard.set(h, forKey: hostKey)
            Vault.write(h.nilIfEmpty, "host")
        }
    }
    /// The hosted app (cloud/): where a pairing code is good. Empty until it is online.
    static var hub: String { (Bundle.main.object(forInfoDictionaryKey: "CompanionHub") as? String) ?? "" }
    /// A build with no computer built in (the App Store's) has nothing to show until it is paired.
    static var needsPairing: Bool { Pairing.token == nil && host.isEmpty }
    static var base: URL {
        let h = host.trimmingCharacters(in: .whitespaces)
        if Pairing.token != nil { return URL(string: "https://\(h)")! }     // the token never travels in the clear
        return URL(string: h.hasPrefix("http") ? h : "http://\(h)") ?? URL(string: "http://localhost:4210")!
    }
    static func url(_ path: String) -> URL { URL(string: path, relativeTo: base)!.absoluteURL }

    static let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 12
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()

    static func request(_ path: String, _ method: String = "GET", body: [String: String]? = nil) -> URLRequest {
        var r = URLRequest(url: url(path))
        r.httpMethod = method
        if let t = Pairing.token, r.url?.host == base.host { r.setValue("Bearer \(t)", forHTTPHeaderField: "authorization") }
        if method != "GET" { r.setValue("1", forHTTPHeaderField: "x-companion") }
        if let body { r.httpBody = try? JSONEncoder().encode(body) }
        return r
    }

    private struct Refusal: Decodable { let error: String? }
    static func get<T: Decodable>(_ path: String, as: T.Type) async throws -> T {
        try JSONDecoder().decode(T.self, from: try await fetch(path))
    }
    /// The answer as it came: the app keeps the last one for a launch with no connection (Saved).
    static func fetch(_ path: String) async throws -> Data {
        guard !needsPairing else { throw URLError(.userAuthenticationRequired) }
        let (data, resp) = try await session.data(for: request(path))
        if let h = resp as? HTTPURLResponse, h.statusCode != 200 {
            throw NSError(domain: "Companion", code: h.statusCode,
                          userInfo: [NSLocalizedDescriptionKey: (try? JSONDecoder().decode(Refusal.self, from: data))?.error ?? "The server answered \(h.statusCode)."])
        }
        return data
    }

    static func characters() async throws -> [Summary] { try await get("/api/characters", as: CharacterList.self).characters }

    static func character(_ key: String) async throws -> Detail {
        let k = key.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? key
        return try await get("/api/character/\(k)", as: Detail.self)
    }

    /// The main (COMPANION_MAIN on the server), else the most recently played.
    static func pick(_ list: [Summary], key: String?) -> Summary? {
        if let key, let c = list.first(where: { $0.key == key }) { return c }
        return list.first(where: { $0.main == true }) ?? list.first
    }

    static func data(_ path: String) async throws -> Data {
        guard !needsPairing else { throw URLError(.userAuthenticationRequired) }
        let (d, resp) = try await session.data(for: request(path))
        if let h = resp as? HTTPURLResponse, h.statusCode != 200 { throw URLError(.badServerResponse) }
        return d
    }
}

// MARK: - Pairing with the hosted app

/// Small secrets in the keychain group the app and its widgets share.
enum Vault {
    private static func query(_ account: String) -> [CFString: Any] {
        var q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "companion.hub", kSecAttrAccount: account]
        if let g = Bundle.main.object(forInfoDictionaryKey: "CompanionKeychainGroup") as? String, !g.isEmpty, !g.hasPrefix(".") { q[kSecAttrAccessGroup] = g }
        return q
    }
    static func read(_ account: String) -> String? {
        var q = query(account); q[kSecReturnData] = true; q[kSecMatchLimit] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func write(_ value: String?, _ account: String) {
        SecItemDelete(query(account) as CFDictionary)
        guard let v = value?.data(using: .utf8) else { return }
        var q = query(account); q[kSecValueData] = v
        q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly   // Lock Screen widgets need it; backups do not get it
        SecItemAdd(q as CFDictionary, nil)
    }
}

/// The phone's token. It can read this player's characters, disconnect itself or delete everything stored online; it
/// cannot change anything.
enum Pairing {
    static var token: String? {
        get { Vault.read("token") }
        set { Vault.write(newValue, "token") }
    }
    static var isDemo: Bool { token == "demo" }

    private struct Reply: Decodable { let token: String?; let error: String? }
    struct Failed: LocalizedError { let errorDescription: String? }
    private static func send(_ r: URLRequest) async throws -> Reply {
        let (data, resp) = try await Server.session.data(for: r)
        let reply = try? JSONDecoder().decode(Reply.self, from: data)
        guard (resp as? HTTPURLResponse)?.statusCode == 200, let reply else { throw Failed(errorDescription: reply?.error ?? "Could not reach the server. Try again.") }
        return reply
    }
    static func claim(_ code: String) async throws {
        guard !Server.hub.isEmpty, let u = URL(string: "https://\(Server.hub)/hub/claim") else { throw Failed(errorDescription: "Pairing is not open yet.") }
        var r = URLRequest(url: u)
        r.httpMethod = "POST"; r.setValue("1", forHTTPHeaderField: "x-companion"); r.httpBody = try JSONEncoder().encode(["code": code])
        guard let t = try await send(r).token else { throw Failed(errorDescription: "Could not connect. Try again.") }
        token = t
        guard token == t else { throw Failed(errorDescription: "This phone could not save the connection.") }
    }
    /// This phone only.
    static func leave() async { _ = try? await send(Server.request("/hub/leave", "POST")); token = nil }
    static func eraseAll() async throws { _ = try await send(Server.request("/hub/account", "DELETE")); token = nil }
}

// MARK: - Pictures

enum Picture {
    /// Downsample without decoding the full 2160 px render (widgets have ~30 MB), then crop to the figure.
    static func fit(_ data: Data, max: Int, crop: Bool = true) -> CGImage? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: max,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
        ]
        guard let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
        return crop ? figure(img) ?? img : img
    }

    /// The renders are a figure on a flat backdrop: find the figure's box against the corner colour,
    /// pad it and make it square so the widget shows the character, not the empty room.
    static func figure(_ img: CGImage) -> CGImage? {
        let w = img.width, h = img.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        let bg = (Int(px[0]), Int(px[1]), Int(px[2]))
        var minX = w, minY = h, maxX = -1, maxY = -1
        for y in stride(from: 0, to: h, by: 2) {
            for x in stride(from: 0, to: w, by: 2) {
                let i = (y * w + x) * 4
                let d = abs(Int(px[i]) - bg.0) + abs(Int(px[i + 1]) - bg.1) + abs(Int(px[i + 2]) - bg.2)
                if d > 36 { minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y) }
            }
        }
        guard maxX > minX, maxY > minY else { return nil }
        // square around the figure, a little air, never past the picture
        let side = min(Swift.max(maxX - minX, maxY - minY) * 112 / 100, min(w, h))
        let cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
        let x0 = Swift.max(0, min(w - side, cx - side / 2)), y0 = Swift.max(0, min(h - side, cy - side / 2))
        // the bitmap's rows run top to bottom, as CGImage cropping does
        return img.cropping(to: CGRect(x: x0, y: y0, width: side, height: side))
    }
}

// MARK: - Look

extension Color {
    init(hex: String?, fallback: Color = .orange) {
        guard var s = hex?.trimmingCharacters(in: .whitespaces), !s.isEmpty else { self = fallback; return }
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6, let v = UInt32(s, radix: 16) else { self = fallback; return }
        self = Color(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
    }
    // "Night elf at dusk": the same tokens as app/app.css (DESIGN.md)
    static let night = Color(red: 11 / 255, green: 8 / 255, blue: 20 / 255)
    static let surface = Color(red: 22 / 255, green: 17 / 255, blue: 34 / 255)
    static let surface2 = Color(red: 31 / 255, green: 25 / 255, blue: 48 / 255)
    static let line = Color(red: 222 / 255, green: 210 / 255, blue: 255 / 255).opacity(0.08)
    static let line2 = Color(red: 222 / 255, green: 210 / 255, blue: 255 / 255).opacity(0.17)
    static let ember = Color(red: 255 / 255, green: 154 / 255, blue: 77 / 255)
    static let good = Color(red: 98 / 255, green: 227 / 255, blue: 154 / 255)
    static let ink = Color(red: 244 / 255, green: 241 / 255, blue: 250 / 255)          // --text
    static let onGold = Color(red: 35 / 255, green: 20 / 255, blue: 5 / 255)
    static let muted = Color(red: 171 / 255, green: 163 / 255, blue: 191 / 255)
    static let dim = Color(red: 137 / 255, green: 129 / 255, blue: 159 / 255)
    static let gold = Color(red: 245 / 255, green: 196 / 255, blue: 81 / 255)
    static let goldHi = Color(red: 1, green: 231 / 255, blue: 163 / 255)
    static let goldLo = Color(red: 201 / 255, green: 138 / 255, blue: 34 / 255)
    static let violet = Color(red: 143 / 255, green: 92 / 255, blue: 1)
    static let violetHi = Color(red: 199 / 255, green: 162 / 255, blue: 1)

    static let goldFill = LinearGradient(stops: [.init(color: .goldHi, location: 0), .init(color: .gold, location: 0.45), .init(color: .goldLo, location: 1)], startPoint: .top, endPoint: .bottom)

    static func quality(_ q: String?) -> Color {
        switch q?.lowercased() {
        case "poor": return Color(hex: "#9d9d9d")
        case "uncommon": return Color(hex: "#55d95f")
        case "rare": return Color(hex: "#4a9eff")
        case "epic": return Color(hex: "#bf7cff")
        case "legendary": return Color(hex: "#ff8000")
        case "artifact", "heirloom": return Color(hex: "#e6cc80")
        default: return .white
        }
    }
}

extension Font {
    /// Cinzel (OFL, bundled in the app and the widgets): names and titles, as on the web app. Falls back to the system font if it is missing.
    static func cinzel(_ size: CGFloat, _ weight: Font.Weight = .bold) -> Font { .custom("Cinzel", size: size).weight(weight) }
}

/// The altstar star, the same curve as the app icon (app/icon.html).
struct Star: Shape {
    func path(in r: CGRect) -> Path {
        let s = min(r.width, r.height) / 136, x0 = r.midX, y0 = r.midY       // the icon's star is 136 across
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x0 + x * s, y: y0 + y * s) }
        var path = Path()
        path.move(to: p(0, -68))
        path.addCurve(to: p(68, 0), control1: p(5, -24), control2: p(24, -5))
        path.addCurve(to: p(0, 68), control1: p(24, 5), control2: p(5, 24))
        path.addCurve(to: p(-68, 0), control1: p(-5, 24), control2: p(-24, 5))
        path.addCurve(to: p(0, -68), control1: p(-24, -5), control2: p(-5, -24))
        path.closeSubpath()
        return path
    }
}

enum Fmt {
    static func money(_ copper: Double?) -> String? {
        guard let c = copper.map({ Int($0) }) else { return nil }
        let g = c / 10000, s = (c / 100) % 100, cu = c % 100
        if g > 0 { return "\(g)g \(s)s" }
        if s > 0 { return "\(s)s \(cu)c" }
        return "\(cu)c"
    }
    static func ago(_ t: Double?) -> String? {
        guard let t, t > 0 else { return nil }
        let d = Date(timeIntervalSince1970: t > 1e12 ? t / 1000 : t)
        let f = RelativeDateTimeFormatter(); f.unitsStyle = .short
        return f.localizedString(for: d, relativeTo: .now)
    }
    static func hours(_ s: Double?) -> String? {
        guard let s, s > 0 else { return nil }
        let m = Int(s) / 60
        return m >= 60 ? "\(m / 60)h \(m % 60)m" : "\(m)m"
    }
}
