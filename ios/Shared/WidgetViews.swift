import SwiftUI
import WidgetKit

// The widget's data and views, shared so the app can draw them too (WidgetShots).

// MARK: - Data

struct Snap: Codable {
    var key: String
    var name: String
    var line: String
    var level: Int?
    var color: String?
    var ilvl: Double?
    var xp: Double?
    var xpMax: Double?
    var zone: String?
    var subzone: String?
    var money: Double?
    var plan: String?
    var takenAt: Double?
    var recent: [String] = []
    var picture: Data?
    var xpFraction: Double? { guard let xp, let xpMax, xpMax > 0 else { return nil }; return min(xp / xpMax, 1) }
    var place: String? { [zone, subzone].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ").nilIfEmpty }
}

extension Snap {
    /// Read a character from the server (nil key = the main), keep it in the cache, and return it.
    static func load(_ id: String?) async throws -> Snap {
        let list = try await Server.characters()
        guard let pick = Server.pick(list, key: id) else { throw URLError(.fileDoesNotExist) }
        let d = try await Server.character(pick.key)
        let f = d.model.forever, p = d.model.progress                 // a Forever character fills the first, a retail one the second
        let levelling = d.level ?? 0 < p?.maxLevel ?? 999
        var s = Snap(key: d.key, name: d.name, line: d.line ?? "", level: d.level, color: d.color, ilvl: d.ilvl,
                     xp: f?.xp ?? (levelling ? p?.xp : nil), xpMax: f?.xpMax ?? (levelling ? p?.xpMax : nil),
                     zone: f?.zone ?? p?.zone, subzone: f?.subzone, money: f?.money ?? p?.money, plan: f?.plan?.title,
                     takenAt: d.takenAt)
        s.recent = (d.model.journal?.first?.entries ?? []).filter { $0.quote != true }.prefix(3).compactMap { $0.title }
        // keep the old picture if the render is momentarily unavailable
        let last = Cache.read(id), old = last?.key == d.key ? last?.picture : nil
        if let p = d.portrait, let data = try? await Server.data(p), let cg = Picture.fit(data, max: 700) {
            s.picture = UIImage(cgImage: cg).jpegData(compressionQuality: 0.85)
        } else { s.picture = old }
        Cache.write(s, for: id)
        return s
    }
}

extension String { var nilIfEmpty: String? { isEmpty ? nil : self } }

struct E: TimelineEntry {
    let date: Date
    let snap: Snap?
    let stale: Bool
}

/// The last good read, in the widget's own container, so a dropped connection never blanks the widget. Named after where
/// it came from: once the phone is disconnected or its data deleted, the copy goes too.
enum Cache {
    private static var dir: URL { FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0] }
    private static func safe(_ s: String) -> String { String(s.map { $0.isLetter || $0.isNumber ? $0 : "_" }) }
    private static var prefix: String { "snap-\(safe(Pairing.isDemo ? "demo" : Server.host))-" }
    static func file(_ id: String?) -> URL { dir.appendingPathComponent("\(prefix)\(safe(id ?? "main")).json") }
    static func read(_ id: String?) -> Snap? { (try? Data(contentsOf: file(id))).flatMap { try? JSONDecoder().decode(Snap.self, from: $0) } }
    static func write(_ s: Snap, for id: String?) { if let d = try? JSONEncoder().encode(s) { try? d.write(to: file(id)) } }
    /// Drop what came from anywhere else; `all` drops everything.
    static func tidy(all: Bool = false) {
        let keep = prefix
        for f in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? []
        where f.lastPathComponent.hasPrefix("snap-") && (all || !f.lastPathComponent.hasPrefix(keep)) { try? FileManager.default.removeItem(at: f) }
    }
}

// MARK: - Views

struct WidgetView: View {
    let e: E
    var forced: WidgetFamily? = nil
    @Environment(\.widgetFamily) var envFamily
    var family: WidgetFamily { forced ?? envFamily }

    var body: some View {
        if let s = e.snap {
            switch family {
            case .accessoryInline: Text("\(s.name) · \(s.level.map { "\($0)" } ?? "") \(s.zone.map { "· \($0)" } ?? "")")
            case .accessoryCircular: circular(s)
            case .accessoryRectangular: rectangular(s)
            case .systemMedium: medium(s)
            case .systemLarge: large(s)
            default: small(s)
            }
        } else if family == .accessoryInline { Text("Open altstar") }
        else if family == .accessoryCircular { Star().padding(16).widgetAccentable() }
        else {
            VStack(spacing: 8) {
                Star().fill(Color.goldFill).frame(width: 34, height: 34).widgetAccentable()
                Text("Open altstar").font(.caption.weight(.semibold)).foregroundStyle(Color.muted)
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    @ViewBuilder func picture(_ s: Snap) -> some View {
        if let d = s.picture, let ui = UIImage(data: d) { Image(uiImage: ui).resizable().scaledToFill() }
        else {
            ZStack {
                RadialGradient(colors: [Color.violet.opacity(0.42), .clear], center: .center, startRadius: 0, endRadius: 100)
                Text(String(s.name.prefix(1))).font(.cinzel(72)).foregroundStyle(Color.gold.opacity(0.35))
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    func bar(_ s: Snap, height: CGFloat = 5) -> some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.15))
                Capsule().fill(LinearGradient(colors: [Color(hex: "#6a3dff"), Color.violetHi], startPoint: .leading, endPoint: .trailing)).frame(width: g.size.width * (s.xpFraction ?? 0))
            }
        }.frame(height: height)
    }

    func levelBadge(_ s: Snap) -> some View {
        Text(s.level.map(String.init) ?? "?")
            .font(.system(size: 14, weight: .bold).monospacedDigit()).foregroundStyle(Color.gold)
            .frame(width: 30, height: 30)
            .background(Circle().fill(Color.night.opacity(0.85)))
            .overlay(Circle().stroke(Color.gold.opacity(0.7), lineWidth: 1.5))
    }

    var staleMark: some View {
        Group { if e.stale { Image(systemName: "icloud.slash").font(.system(size: 10)).foregroundStyle(Color.muted) } }
    }

    func small(_ s: Snap) -> some View {
        ZStack(alignment: .bottomLeading) {
            picture(s)
            LinearGradient(colors: [.clear, .night.opacity(0.95)], startPoint: .init(x: 0.5, y: 0.45), endPoint: .bottom)
            VStack(alignment: .leading, spacing: 3) {
                HStack { levelBadge(s); Spacer(); staleMark }
                Spacer()
                Text(s.name).font(.cinzel(17)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.7)
                if let z = s.zone { Text(z).font(.caption2).foregroundStyle(Color.muted).lineLimit(1) }
                if s.xpFraction != nil { bar(s, height: 4) }
            }.padding(10)
        }
    }

    func info(_ s: Snap) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text(s.name).font(.cinzel(20)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.7)
                Spacer(minLength: 0); staleMark
            }
            Text(s.line).font(.caption).foregroundStyle(Color.muted).lineLimit(1).minimumScaleFactor(0.8)
            if let f = s.xpFraction {
                bar(s).padding(.top, 4)
                Text("\(Int(f * 100))% to \((s.level ?? 0) + 1)").font(.caption2.monospacedDigit()).foregroundStyle(Color.muted)
            } else if let i = s.ilvl {
                Text("Item level \(String(format: "%.1f", i))").font(.caption2).foregroundStyle(Color.muted)
            }
            Spacer(minLength: 2)
            if let p = s.place { Label(p, systemImage: "map").font(.caption2).lineLimit(1) }
            if let m = Fmt.money(s.money) { Label(m, systemImage: "dollarsign.circle").font(.caption2) }
        }
    }

    /// The render's backdrop is a touch lighter than the widget; fade its edge into the night.
    func faded(_ s: Snap, edge: Edge = .trailing) -> some View {
        picture(s).overlay(
            LinearGradient(colors: [.clear, .night], startPoint: edge == .trailing ? .init(x: 0.7, y: 0.5) : .init(x: 0.5, y: 0.7),
                           endPoint: edge == .trailing ? .trailing : .bottom))
    }

    func medium(_ s: Snap) -> some View {
        HStack(spacing: 10) {
            faded(s).frame(width: 150).clipped()
            info(s).padding(.vertical, 14).padding(.trailing, 14)
        }
    }

    func large(_ s: Snap) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 10) {
                ZStack(alignment: .topLeading) {
                    faded(s).frame(width: 175, height: 190).clipped()
                    levelBadge(s).padding(10)
                }
                info(s).padding(.vertical, 14).padding(.trailing, 14)
            }.frame(height: 190)
            VStack(alignment: .leading, spacing: 7) {
                if let plan = s.plan {
                    Label(plan, systemImage: "flag.fill").font(.caption.weight(.semibold)).lineLimit(2).foregroundStyle(Color.gold)
                }
                ForEach(s.recent, id: \.self) { r in
                    Text("· \(r)").font(.caption).foregroundStyle(Color.muted).lineLimit(1)
                }
                Spacer(minLength: 0)
                if let t = Fmt.ago(s.takenAt) { Text("saved \(t)").font(.caption2).foregroundStyle(Color.muted) }
            }.padding(14)
        }
    }

    func circular(_ s: Snap) -> some View {
        Gauge(value: s.xpFraction ?? 1) {
            Text("lvl")
        } currentValueLabel: {
            Text(s.level.map(String.init) ?? "?").font(.system(.title3).weight(.bold).monospacedDigit())
        }
        .gaugeStyle(.accessoryCircularCapacity)
        .widgetAccentable()
    }

    func rectangular(_ s: Snap) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(s.name) · \(s.level.map(String.init) ?? "?")").font(.headline).widgetAccentable().lineLimit(1)
            if let f = s.xpFraction {
                Gauge(value: f) { EmptyView() }.gaugeStyle(.accessoryLinearCapacity)
            }
            Text(s.place ?? s.line).font(.caption).lineLimit(1)
        }
    }
}
