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

    // The character standing over a pool of violet light, the name card rising over their feet (as on the web app).
    var hero: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .bottom) {
                RadialGradient(colors: [Color.violet.opacity(0.55), .clear], center: UnitPoint(x: 0.5, y: 0.62), startRadius: 0, endRadius: 190)
                Ellipse().fill(RadialGradient(colors: [Color.gold.opacity(0.32), .clear], center: .center, startRadius: 0, endRadius: 120))
                    .frame(width: 250, height: 44).offset(y: 14)
                if let picture {
                    Image(uiImage: picture).resizable().scaledToFit().frame(height: 330)
                        .shadow(color: .black.opacity(0.7), radius: 20, y: 14).offset(y: 34)
                } else {
                    Text(String(d.name.prefix(1))).font(.cinzel(150)).foregroundStyle(Color.gold.opacity(0.2)).frame(maxHeight: .infinity)
                }
            }
            .frame(height: 290).frame(maxWidth: .infinity)

            VStack(alignment: .leading, spacing: 4) {
                Text(d.game == "forever" ? "WOW FOREVER" : (d.realm ?? "Retail").uppercased())
                    .font(.caption2.weight(.bold)).tracking(1.2).foregroundStyle(Color.gold)
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background(Capsule().fill(Color.gold.opacity(0.12))).overlay(Capsule().stroke(Color.gold.opacity(0.3)))
                Text(d.name).font(.cinzel(34, .heavy)).foregroundStyle(Color.gold)
                    .shadow(color: Color.gold.opacity(0.3), radius: 12).padding(.top, 8)
                Text(d.line ?? "").font(.subheadline).foregroundStyle(.white)
                if let r = d.realm { Text(r).font(.footnote).foregroundStyle(Color.muted) }
                HStack(spacing: 9) {
                    if let l = d.level { tile("Level", "\(l)") }
                    if let m = Fmt.money(f?.money) { tile("Gold", m) }
                    if d.game != "forever", let i = d.ilvl { tile("Item level", String(format: "%.0f", i)) }
                }
                .padding(.top, 12)
            }
            .padding(18).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 28).fill(LinearGradient(colors: [Color.surface2.opacity(0.97), Color.surface], startPoint: .top, endPoint: .bottom)))
            .overlay(RoundedRectangle(cornerRadius: 28).stroke(Color.line2, lineWidth: 1))
            .shadow(color: .black.opacity(0.45), radius: 18, y: 10)
            .padding(.top, -18)
        }
    }

    func tile(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundStyle(Color.muted)
            Text(value).font(.title3.weight(.bold).monospacedDigit()).foregroundStyle(Color.gold).lineLimit(1).minimumScaleFactor(0.6)
        }
        .padding(.horizontal, 12).padding(.vertical, 10).frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 16).fill(LinearGradient(colors: [Color.surface2, Color.surface], startPoint: .topLeading, endPoint: .bottomTrailing)))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.line, lineWidth: 1))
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
            Text(v).font(.headline.monospacedDigit()).foregroundStyle(Color.gold).lineLimit(1).minimumScaleFactor(0.6)
            Text(l).font(.caption2).foregroundStyle(Color.muted)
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
                            Capsule().fill(LinearGradient(colors: [Color.goldLo, Color.goldHi], startPoint: .leading, endPoint: .trailing))
                                .frame(width: g.size.width * min(Double(x.rank ?? 0) / Double(max(x.max ?? 1, 1)), 1))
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
                    Capsule().fill(LinearGradient(colors: [Color(hex: "#6a3dff"), Color.violetHi], startPoint: .leading, endPoint: .trailing))
                        .frame(width: g.size.width * min(xp / max, 1))
                        .shadow(color: Color.violet.opacity(0.7), radius: 6)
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
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 9) {
                Rectangle().fill(LinearGradient(colors: [Color.goldHi, Color.goldLo], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: 7, height: 7).rotationEffect(.degrees(45)).shadow(color: Color.gold.opacity(0.6), radius: 4)
                Text(title).font(.cinzel(16)).foregroundStyle(.white)
            }
            content
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 22).fill(Color.surface))
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(Color.line, lineWidth: 1))
    }
}

extension Font {
    /// Cinzel (OFL, bundled): names and titles, as on the web app. Falls back to the system serif if it is missing.
    static func cinzel(_ size: CGFloat, _ weight: Font.Weight = .bold) -> Font { .custom("Cinzel", size: size).weight(weight) }
}
