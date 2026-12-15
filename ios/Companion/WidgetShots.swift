#if DEBUG
import SwiftUI
import WidgetKit

// Launch with -widgetShots to draw every widget size to Documents/shots/*.png (for checking the look without a Home Screen).
enum WidgetShots {
    @MainActor static func run() async {
        guard ProcessInfo.processInfo.arguments.contains("-widgetShots") else { return }
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("shots")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let snap = try? await Snap.load(nil)
        let e = E(date: .now, snap: snap, stale: snap == nil)
        let sizes: [(String, WidgetFamily, CGSize)] = [
            ("small", .systemSmall, .init(width: 170, height: 170)),
            ("medium", .systemMedium, .init(width: 364, height: 170)),
            ("large", .systemLarge, .init(width: 364, height: 382)),
            ("rect", .accessoryRectangular, .init(width: 172, height: 76)),
            ("circle", .accessoryCircular, .init(width: 76, height: 76)),
        ]
        for (name, fam, size) in sizes {
            let v = WidgetView(e: e, forced: fam)
                .frame(width: size.width, height: size.height)
                .background(Color.night).clipShape(RoundedRectangle(cornerRadius: [.systemSmall, .systemMedium, .systemLarge].contains(fam) ? 22 : 10))
                .environment(\.colorScheme, .dark)
            let r = ImageRenderer(content: v); r.scale = 3
            if let img = r.uiImage, let png = img.pngData() { try? png.write(to: dir.appendingPathComponent("\(name).png")) }
        }
        if let list = try? await Server.characters(), let pick = Server.pick(list, key: nil), let d = try? await Server.character(pick.key) {
            var pic: UIImage?
            if let p = d.portrait, let data = try? await Server.data(p), let cg = Picture.fit(data, max: 1200) { pic = UIImage(cgImage: cg) }
            let page = ScrollView { CharacterPage(d: d, picture: pic) }.frame(width: 393, height: 2400).background(Color.night).environment(\.colorScheme, .dark)
            let r = ImageRenderer(content: CharacterPage(d: d, picture: pic).frame(width: 393).background(Color.night).environment(\.colorScheme, .dark)); r.scale = 2
            _ = page
            if let png = r.uiImage?.pngData() { try? png.write(to: dir.appendingPathComponent("app.png")) }
        }
        print("WIDGETSHOTS \(dir.path)")
    }
}
#endif
