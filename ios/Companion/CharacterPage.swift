import SwiftUI

struct CharacterPage: View {
    let d: Detail
    let picture: UIImage?
    var tint: Color { Color(hex: d.color) }
    var f: Forever? { d.model.forever }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            hero
            if let f, let xp = f.xp, let max = f.xpMax, max > 0 { XPBar(xp: xp, max: max, tint: tint) }
            facts
            if let plan = f?.plan?.title { Card(title: "Next") { Text(plan).font(.subheadline) } }
            if let t = f?.day, (t.seconds ?? 0) > 0 { today(t) }
            if let gear = d.model.gear, !gear.isEmpty { gearCard(gear) }
            if let stats = d.model.stats, !stats.isEmpty { statsCard(stats) }
            if let p = f?.professions, !p.isEmpty { professions(p) }
            if let j = d.model.journal?.first { journal(j) }
            if let t = Fmt.ago(d.takenAt) {
                Text("Snapshot \(t)").font(.caption).foregroundStyle(.secondary).frame(maxWidth: .infinity)
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 32)
    }

    var hero: some View {
        ZStack(alignment: .bottomLeading) {
            Group {
                if let picture { Image(uiImage: picture).resizable().scaledToFill() }
                else { Rectangle().fill(tint.opacity(0.15)).overlay(Image(systemName: "person.fill").font(.system(size: 80)).foregroundStyle(tint.opacity(0.4))) }
            }
            .frame(maxWidth: .infinity).frame(height: 380).clipped()
            LinearGradient(colors: [.clear, .night.opacity(0.95)], startPoint: .center, endPoint: .bottom)
            VStack(alignment: .leading, spacing: 4) {
                Text(f?.displayName ?? d.name).font(.system(size: 34, weight: .bold, design: .serif)).foregroundStyle(Color.gold)
                    .shadow(color: .orange.opacity(0.5), radius: 8)
                Text(d.line ?? "").font(.headline).foregroundStyle(tint)
                if let r = d.realm { Text(r).font(.subheadline).foregroundStyle(.secondary) }
            }
            .padding(16)
        }
        .clipShape(RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(tint.opacity(0.35), lineWidth: 1))
    }

    var facts: some View {
        let items: [(String, String)] = [
            f?.zone.map { ("map", [$0, f?.subzone].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")) },
            Fmt.money(f?.money).map { ("dollarsign.circle", $0) },
            d.ilvl.map { ("shield.lefthalf.filled", "Item level \(String(format: "%.1f", $0))") },
            f?.hearth.map { ("house", "Hearth: \($0)") },
            d.model.character?.guild.map { ("person.3", "<\($0)>") },
            Fmt.hours(d.model.character?.played).map { ("hourglass", "\($0) played") },
        ].compactMap { $0 }
        return LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 10) {
            ForEach(items, id: \.1) { i in
                Label(i.1, systemImage: i.0).font(.subheadline).lineLimit(1).minimumScaleFactor(0.8)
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
            Text(v).font(.headline.monospacedDigit()).lineLimit(1).minimumScaleFactor(0.6)
            Text(l).font(.caption2).foregroundStyle(.secondary)
        }.frame(maxWidth: .infinity)
    }

    func gearCard(_ gear: [Gear]) -> some View {
        Card(title: "Gear") {
            VStack(spacing: 8) {
                ForEach(gear) { g in
                    HStack(spacing: 10) {
                        AsyncImage(url: g.itemId.map { Server.url("/icon/item/\($0).png") }) { img in img.resizable() } placeholder: {
                            RoundedRectangle(cornerRadius: 4).fill(Color.white.opacity(0.06))
                        }
                        .frame(width: 30, height: 30).clipShape(RoundedRectangle(cornerRadius: 5))
                        .overlay(RoundedRectangle(cornerRadius: 5).stroke(Color.quality(g.quality).opacity(0.7), lineWidth: 1))
                        VStack(alignment: .leading, spacing: 0) {
                            Text(g.name ?? "—").font(.subheadline.weight(.semibold)).foregroundStyle(Color.quality(g.quality)).lineLimit(1)
                            Text(g.slotName ?? g.slot ?? "").font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if let i = g.ilvl { Text("\(i)").font(.caption.monospacedDigit()).foregroundStyle(.secondary) }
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
                        Text("\(x.rank ?? 0)/\(x.max ?? 0)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                    }
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.white.opacity(0.08))
                            Capsule().fill(tint).frame(width: g.size.width * min(Double(x.rank ?? 0) / Double(max(x.max ?? 1, 1)), 1))
                        }
                    }.frame(height: 6)
                }
            }
        }
    }

    func journal(_ j: Day) -> some View {
        Card(title: j.day) {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Array(j.entries.prefix(12).enumerated()), id: \.offset) { _, e in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(e.time ?? "").font(.caption2.monospacedDigit()).foregroundStyle(.secondary).frame(width: 56, alignment: .leading)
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
                    Capsule().fill(LinearGradient(colors: [Color(hex: "#5a2fa0"), Color(hex: "#a335ee")], startPoint: .leading, endPoint: .trailing))
                        .frame(width: g.size.width * min(xp / max, 1))
                }
            }.frame(height: 10)
            HStack {
                Text("\(Int(xp).formatted()) / \(Int(max).formatted()) XP").font(.caption.monospacedDigit())
                Spacer()
                Text("\(Int(xp / max * 100))%").font(.caption.monospacedDigit().weight(.semibold))
            }.foregroundStyle(.secondary)
        }
    }
}

struct Card<C: View>: View {
    let title: String
    @ViewBuilder let content: C
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title.uppercased()).font(.caption.weight(.bold)).foregroundStyle(Color.gold.opacity(0.85)).tracking(1)
            content
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14).fill(Color.white.opacity(0.05)))
    }
}
