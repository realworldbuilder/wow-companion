import WidgetKit
import SwiftUI
import AppIntents

// Your character on the Home Screen, Lock Screen and StandBy. Each widget can follow any character
// (long-press → Edit Widget); left alone it follows the server's main.

@main
struct CompanionWidgets: WidgetBundle {
    var body: some Widget { CharacterWidget() }
}

struct CharacterWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "character", intent: PickCharacter.self, provider: Provider()) { e in
            WidgetView(e: e).containerBackground(for: .widget) { Color.night }
        }
        .configurationDisplayName("Character")
        .description("Your character, level, XP and where they are.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
        .contentMarginsDisabled()
    }
}

// MARK: - Choosing a character

struct CharacterEntity: AppEntity {
    let id: String
    let name: String
    let line: String
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Character"
    static var defaultQuery = CharacterQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)", subtitle: "\(line)") }
}

struct CharacterQuery: EntityQuery {
    func all() async throws -> [CharacterEntity] {
        try await Server.characters().map { CharacterEntity(id: $0.key, name: $0.name, line: $0.line ?? "") }
    }
    func entities(for ids: [String]) async throws -> [CharacterEntity] { try await all().filter { ids.contains($0.id) } }
    func suggestedEntities() async throws -> [CharacterEntity] { try await all() }
}

struct PickCharacter: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Character"
    static var description = IntentDescription("Which character this widget shows.")
    @Parameter(title: "Character") var character: CharacterEntity?
}

struct Provider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> E {
        E(date: .now, snap: Snap(key: "", name: "Adventurer", line: "Level 46 Night Elf Hunter", level: 46, color: "#aad372",
                                 xp: 92873, xpMax: 123200, zone: "Tanaris", subzone: "Gadgetzan", money: 104850), stale: false)
    }

    func snapshot(for c: PickCharacter, in context: Context) async -> E {
        if context.isPreview, let cached = Cache.read(c.character?.id) { return E(date: .now, snap: cached, stale: false) }
        return await entry(c, context)
    }

    func timeline(for c: PickCharacter, in context: Context) async -> Timeline<E> {
        let e = await entry(c, context)
        // try again sooner when the computer was out of reach
        let next = Calendar.current.date(byAdding: .minute, value: e.stale ? 10 : 15, to: .now)!
        return Timeline(entries: [e], policy: .after(next))
    }

    func entry(_ c: PickCharacter, _ context: Context) async -> E {
        Cache.tidy(all: Server.needsPairing)
        do {
            let s = try await Snap.load(c.character?.id)
            return E(date: .now, snap: s, stale: false)
        } catch let e as NSError where e.domain == "Companion" && e.code == 401 {   // disconnected, or deleted online
            Cache.tidy(all: true)
            return E(date: .now, snap: nil, stale: true)
        } catch {
            return E(date: .now, snap: Cache.read(c.character?.id), stale: true)
        }
    }
}

