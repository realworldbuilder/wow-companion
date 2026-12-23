import Foundation
import SwiftUI
import ImageIO

// The WoW Companion server's JSON (server.mjs): /api/characters and /api/character/<key>.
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
        if let h = UserDefaults.standard.string(forKey: hostKey), !h.isEmpty { return h }
        return (Bundle.main.object(forInfoDictionaryKey: "CompanionHost") as? String) ?? "localhost:4210"
    }
    static var base: URL {
        let h = host.trimmingCharacters(in: .whitespaces)
        return URL(string: h.hasPrefix("http") ? h : "http://\(h)")!
    }
    static func url(_ path: String) -> URL { URL(string: path, relativeTo: base)!.absoluteURL }

    static let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 12
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()

    static func get<T: Decodable>(_ path: String, as: T.Type) async throws -> T {
        let (data, resp) = try await session.data(from: url(path))
        if let h = resp as? HTTPURLResponse, h.statusCode != 200 {
            throw NSError(domain: "Companion", code: h.statusCode,
                          userInfo: [NSLocalizedDescriptionKey: String(data: data, encoding: .utf8) ?? "HTTP \(h.statusCode)"])
        }
        return try JSONDecoder().decode(T.self, from: data)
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
        let (d, resp) = try await session.data(from: url(path))
        if let h = resp as? HTTPURLResponse, h.statusCode != 200 { throw URLError(.badServerResponse) }
        return d
    }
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
    static let night = Color(red: 14 / 255, green: 9 / 255, blue: 32 / 255)
    static let surface = Color(red: 27 / 255, green: 19 / 255, blue: 54 / 255)
    static let surface2 = Color(red: 37 / 255, green: 27 / 255, blue: 70 / 255)
    static let line = Color(red: 190 / 255, green: 160 / 255, blue: 1).opacity(0.11)
    static let line2 = Color(red: 214 / 255, green: 190 / 255, blue: 1).opacity(0.2)
    static let muted = Color(red: 173 / 255, green: 160 / 255, blue: 210 / 255)
    static let gold = Color(red: 245 / 255, green: 196 / 255, blue: 81 / 255)
    static let goldHi = Color(red: 1, green: 231 / 255, blue: 163 / 255)
    static let goldLo = Color(red: 201 / 255, green: 138 / 255, blue: 34 / 255)
    static let violet = Color(red: 143 / 255, green: 92 / 255, blue: 1)
    static let violetHi = Color(red: 199 / 255, green: 162 / 255, blue: 1)

    static func quality(_ q: String?) -> Color {
        switch q?.lowercased() {
        case "poor": return Color(hex: "#9d9d9d")
        case "uncommon": return Color(hex: "#1eff00")
        case "rare": return Color(hex: "#0070dd")
        case "epic": return Color(hex: "#a335ee")
        case "legendary": return Color(hex: "#ff8000")
        case "artifact", "heirloom": return Color(hex: "#e6cc80")
        default: return .white
        }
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
