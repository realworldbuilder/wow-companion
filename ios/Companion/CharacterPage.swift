import SwiftUI

struct CharacterPage: View {
    let d: Detail
    let picture: UIImage?
    var tint: Color { Color(hex: d.color) }
    var f: Forever? { d.model.forever }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            hero
            if let xp = f?.xp ?? d.model.progress?.xp, let max = f?.xpMax ?? d.model.progress?.xpMax, max > 0, d.level ?? 0 < d.model.progress?.maxLevel ?? 999 { XPBar(xp: xp, max: max, tint: tint) }
            facts
            if let plan = f?.plan?.title { Card(title: "Next") { Text(plan).font(.subheadline) } }
            if let t = f?.day, (t.seconds ?? 0) > 0 { today(t) }
            if let gear = d.model.gear, !gear.isEmpty { gearCard(gear) }
            if let stats = d.model.stats, !stats.isEmpty { statsCard(stats) }
            if let p = f?.professions, !p.isEmpty { professions(p) }
            if let j = d.model.journal?.first { journal(j) }
            if let t = Fmt.ago(d.takenAt) {
                Text("saved \(t)").font(.caption).foregroundStyle(Color.muted).frame(maxWidth: .infinity)
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 32)
    }

    // The character in front of their own newest screenshot, the name over their feet, then one strip of facts (as the
    // web app's .hero and .facts). The first fact is the only gold one.
    var hero: some View {
        VStack(alignment: .leading, spacing: 10) {
            ZStack(alignment: .bottomLeading) {
                GeometryReader { g in
                    ZStack {
                        RadialGradient(colors: [Color.violet.opacity(0.42), .clear], center: UnitPoint(x: 0.5, y: 0.45), startRadius: 0, endRadius: 240)
                        if let b = d.backdrop {
                            let shot = b.hasPrefix("/shots/")   // the game's bars sit round a screenshot's edge: use its middle
                            AsyncImage(url: Server.url(b)) { $0.resizable().scaledToFill() } placeholder: { Color.clear }
                                .frame(width: g.size.width, height: g.size.height)
                                .scaleEffect(shot ? 2.1 : 1.04).blur(radius: shot ? 9 : 3)
                        }
                    }
                    .frame(width: g.size.width, height: g.size.height).clipped()
                }
                LinearGradient(stops: [.init(color: .night.opacity(0.5), location: 0), .init(color: .clear, location: 0.24), .init(color: .clear, location: 0.45), .init(color: .night, location: 1)], startPoint: .top, endPoint: .bottom)
                if let picture {
                    Image(uiImage: picture).resizable().scaledToFit().frame(height: 440)
                        .shadow(color: .black.opacity(0.55), radius: 18, y: 8)
                        .padding(.top, 14).frame(maxWidth: .infinity).frame(height: 430, alignment: .top)
                } else {
                    Text(String(d.name.prefix(1))).font(.cinzel(150)).foregroundStyle(Color.gold.opacity(0.18)).frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                LinearGradient(stops: [.init(color: .clear, location: 0.48), .init(color: .night.opacity(0.82), location: 0.78), .init(color: .night, location: 0.98)], startPoint: .top, endPoint: .bottom)
                VStack(alignment: .leading, spacing: 3) {
                    Text(d.game == "forever" ? "WoW Forever" : "Midnight").font(.caption.weight(.bold)).foregroundStyle(Color.gold)
                    Text(d.name).font(.cinzel(38, .heavy)).foregroundStyle(.white).shadow(color: .black.opacity(0.7), radius: 10).lineLimit(1).minimumScaleFactor(0.6)
                    Text(d.line ?? "").font(.subheadline).foregroundStyle(.white)
                }
                .padding(.horizontal, 16).padding(.bottom, 6)
            }
            .frame(height: 430).clipped().padding(.horizontal, -16)

            HStack(spacing: 0) {
                let strip: [(String, String)] = [d.level.map { ("Level", "\($0)") }, d.ilvl.map { ("Item level", String(format: "%g", $0)) },
                    (f?.money ?? d.model.progress?.money).map { ("Gold", Int($0 / 10000).formatted()) }].compactMap { $0 }
                ForEach(Array(strip.enumerated()), id: \.offset) { i, s in
                    VStack(alignment: .leading, spacing: 1) {
                        Text(s.0).font(.caption).foregroundStyle(Color.muted)
                        Text(s.1).font(.title2.weight(.bold).monospacedDigit()).foregroundStyle(i == 0 ? Color.gold : .white).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .padding(.leading, i == 0 ? 0 : 14).frame(maxWidth: .infinity, alignment: .leading)
                    .overlay(alignment: .leading) { if i > 0 { Rectangle().fill(Color.line2).frame(width: 1) } }
                }
            }
        }
    }

    var facts: some View {
        let items: [(String, String)] = [
            (f?.zone ?? d.model.progress?.zone).map { ("map", [$0, f?.subzone].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")) },
            (f?.hearth ?? d.model.progress?.hearth).map { ("house", "Hearth: \($0)") },
            d.model.character?.guild.map { ("person.3", "<\($0)>") },
            Fmt.hours(d.model.character?.played).map { ("hourglass", "\($0) played") },
        ].compactMap { $0 }
        return LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 10) {
            ForEach(items, id: \.1) { i in
                Label { Text(i.1) } icon: { Image(systemName: i.0).foregroundStyle(Color.gold) }
                    .font(.subheadline).lineLimit(1).minimumScaleFactor(0.8)
            }
        }
    }

    func today(_ t: Forever.Today) -> some View {
        Card(title: "Last session") {
            HStack {
                stat(Fmt.hours(t.seconds) ?? "–", "played")
                stat("\(Int(t.xp ?? 0).formatted())", "xp")
                stat("\(t.kills ?? 0)", "kills")
                stat("\(t.turnedIn ?? 0)", "quests")
                stat("\(t.deaths ?? 0)", "deaths")
            }
        }
    }

    func stat(_ v: String, _ l: String) -> some View {
        VStack(spacing: 2) {
            Text(v).font(.headline.monospacedDigit()).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
            Text(l).font(.caption2).foregroundStyle(Color.muted)
        }.frame(maxWidth: .infinity)
    }

    /// The lowest item level worn, when the pieces differ: where the next upgrade counts most.
    func lowest(_ gear: [Gear]) -> Int? {
        let levels = gear.filter { $0.slot != "shirt" && $0.slot != "tabard" }.compactMap(\.ilvl)
        guard levels.count > 3, let low = levels.min(), low != levels.max() else { return nil }
        return low
    }

    func gearCard(_ gear: [Gear]) -> some View {
        Card(title: "Gear", aside: d.ilvl.map { "item level \(String(format: "%g", $0))" }) {
            VStack(spacing: 0) {
                ForEach(Array(gear.enumerated()), id: \.offset) { n, g in
                    if n > 0 { Color.line.frame(height: 1).padding(.vertical, 9) }
                    HStack(spacing: 12) {
                        AsyncImage(url: g.itemId.map { Server.url("/icon/item/\($0).png") }) { img in img.resizable() } placeholder: {
                            Color.surface2
                        }
                        .frame(width: 40, height: 40).clipShape(RoundedRectangle(cornerRadius: 11))
                        .overlay(RoundedRectangle(cornerRadius: 11).strokeBorder(Color.quality(g.quality), lineWidth: 1.5))
                        VStack(alignment: .leading, spacing: 0) {
                            Text(g.name ?? "Unknown item").font(.subheadline.weight(.semibold)).foregroundStyle(Color.quality(g.quality)).lineLimit(1)
                            Text(g.slotName ?? g.slot ?? "").font(.caption).foregroundStyle(Color.muted)
                        }
                        Spacer()
                        if let i = g.ilvl, g.slot != "shirt", g.slot != "tabard" { Text("\(i)").font(.callout.weight(.bold).monospacedDigit()).foregroundStyle(i == lowest(gear) ? Color.ember : .white) }
                    }
                }
            }
        }
    }

    func statsCard(_ stats: [String: Num]) -> some View {
        let order = ["health", "strength", "agility", "stamina", "intellect", "spirit", "armor", "crit", "haste", "mastery", "versatility"]
        let keys = stats.keys.sorted { (order.firstIndex(of: $0) ?? 99, $0) < (order.firstIndex(of: $1) ?? 99, $1) }
        return Card(title: "Stats") {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                ForEach(keys, id: \.self) { k in
                    let v = stats[k]!.value
                    let pct = ["crit", "haste", "mastery", "versatility"].contains(k)
                    stat(pct ? String(format: "%.1f%%", v) : Int(v).formatted(), k.capitalized)
                }
            }
        }
    }

    func professions(_ p: [Forever.Profession]) -> some View {
        Card(title: "Professions") {
            VStack(spacing: 8) {
                ForEach(p, id: \.self) { x in
                    HStack {
                        Text(x.name).font(.subheadline)
                        Spacer()
                        Text("\(x.rank ?? 0) / \(x.max ?? 0)").font(.footnote.monospacedDigit()).foregroundStyle(Color.muted)
                    }
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.white.opacity(0.08))
                            Capsule().fill(LinearGradient(colors: [Color.goldLo, Color.goldHi], startPoint: .leading, endPoint: .trailing))
                                .frame(width: g.size.width * min(Double(x.rank ?? 0) / Double(max(x.max ?? 1, 1)), 1))
                        }
                    }.frame(height: 6)
                }
            }
        }
    }

    func journal(_ j: Day) -> some View {
        Card(title: "Journal", aside: j.day.components(separatedBy: ", ").dropFirst().first) {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Array(j.entries.prefix(12).enumerated()), id: \.offset) { _, e in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(e.time ?? "").font(.caption2.monospacedDigit()).foregroundStyle(Color.muted).frame(width: 56, alignment: .leading)
                        if e.quote == true {
                            Text("\(e.speaker ?? "") ").font(.footnote.weight(.semibold)) + Text(e.title ?? "").font(.footnote).italic()
                        } else {
                            Text(e.title ?? e.text ?? "").font(.footnote)
                        }
                    }
                }
            }
        }
    }
}

struct XPBar: View {
    let xp: Double, max: Double, tint: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.08))
                    Capsule().fill(LinearGradient(colors: [Color(hex: "#6a3dff"), Color.violetHi], startPoint: .leading, endPoint: .trailing))
                        .frame(width: g.size.width * min(xp / max, 1))
                        .shadow(color: Color.violet.opacity(0.7), radius: 6)
                }
            }.frame(height: 10)
            HStack {
                Text("\(Int(xp).formatted()) / \(Int(max).formatted()) XP").font(.caption.monospacedDigit())
                Spacer()
                Text("\(Int(xp / max * 100))%").font(.caption.monospacedDigit().weight(.semibold))
            }.foregroundStyle(Color.muted)
        }
    }
}

/// A section as on the web tabs: the title on the page with at most one fact at its right, then one flat card.
struct Card<C: View>: View {
    let title: String
    var aside: String? = nil
    @ViewBuilder let content: C
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(title).font(.cinzel(19)).foregroundStyle(Color.ink)
                Spacer(minLength: 0)
                if let aside { Text(aside).font(.footnote.weight(.semibold)).foregroundStyle(Color.muted) }
            }.lineLimit(1)
            content
                .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 20).fill(Color.surface))
                .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(Color.line, lineWidth: 1))
        }
        .padding(.top, 6)
    }
}

