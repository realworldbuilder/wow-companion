import SwiftUI
import WebKit
import WidgetKit

@main
struct CompanionApp: App {
    var body: some Scene {
        WindowGroup { Root().preferredColorScheme(.dark).tint(.gold) }
    }
    init() {
        // sheets: Cinzel titles over the same night
        let nav = UINavigationBarAppearance()
        nav.configureWithTransparentBackground()
        nav.backgroundColor = UIColor(red: 16 / 255, green: 11 / 255, blue: 29 / 255, alpha: 1)
        func cinzel(_ size: CGFloat) -> UIFont {
            UIFont(descriptor: UIFontDescriptor(fontAttributes: [.family: "Cinzel", .traits: [UIFontDescriptor.TraitKey.weight: UIFont.Weight.bold]]), size: size)
        }
        nav.titleTextAttributes = [.font: cinzel(18), .foregroundColor: UIColor.white]
        UINavigationBar.appearance().standardAppearance = nav
        UINavigationBar.appearance().scrollEdgeAppearance = nav
        if Vault.read("host") == nil, !Server.ownHost.isEmpty { Server.ownHost = Server.ownHost }   // typed before widgets could read it
    }
}

struct Root: View {
    @AppStorage("character") private var chosen = ""
    @Environment(\.scenePhase) private var phase
    // The last character shown opens at once, from the copy kept on the phone; the server's answer replaces it.
    @State private var list: [Summary] = Saved.start.list
    @State private var detail: Detail? = Saved.start.detail
    @State private var picture: UIImage? = Saved.start.picture
    @State private var offline = false             // showing the kept copy: the server did not answer
    @State private var error: String?
    @State private var loading = false
    @State private var settings = false
    @State private var afterSettings: (() -> Void)?   // what Settings asked for, once its sheet is gone: iOS can drop a screen opened over a closing one
    @State private var pairing = Server.needsPairing
    @State private var source = 0                  // goes up when the characters come from somewhere else: the web tabs start afresh

    @State private var tab = "path"
    @State private var opened: Set<String> = ["path"]   // a page is made when first opened, then kept
    @State private var typing = false                   // the keyboard is up: the bar at the bottom makes room
    @State private var covered = false                  // a page's sheet or story fills the screen: both bars step aside
    /// Who the app is about before the server has answered: the kept copy, else the one picked in the kept list.
    private var who: Summary? { Server.pick(list, key: chosen.isEmpty ? nil : chosen) }
    private var key: String? { detail?.key ?? who?.key }
    private var retail: Bool { (detail?.game ?? who?.game ?? "forever") != "forever" }   // the first tab: Path on Forever, Week on retail

    var body: some View {
        Group {
            if pairing && Server.needsPairing { Sky().ignoresSafeArea() } else { tabs.id(source) }
        }
        .sheet(isPresented: $settings, onDismiss: { let next = afterSettings; afterSettings = nil; next?() }) {
            Settings(pair: { openPairing() }) { afterSettings = { connected() } }
        }
        .fullScreenCover(isPresented: $pairing) { Pair(canClose: !Server.needsPairing) { pairing = false; connected() } }
        .task {
            #if DEBUG
            await WidgetShots.run()
            #endif
            await load()
        }
        .onChange(of: phase) { _, p in if p == .active { Task { await load() } } }
    }

    private struct Page { let id, title, icon: String }
    private var pages: [Page] {
        [Page(id: "path", title: retail ? "Week" : "Path", icon: retail ? "calendar" : "point.topleft.down.to.point.bottomright.curvepath"),
         Page(id: "character", title: "Character", icon: "person.crop.square"),
         Page(id: "build", title: "Build", icon: "square.stack.3d.up"),
         Page(id: "keys", title: "Armory", icon: "shield.lefthalf.filled")]
            + (retail ? [Page(id: "guide", title: "Guide", icon: "book.closed")] : [])
            + [Page(id: "journal", title: "Journal", icon: "text.book.closed")]
    }

    /// The app's own frame: the pages under one bar at the top, then a docked bar. The system's tab bar folds a sixth tab
    /// into "More", which puts a second bar above the page and pushes it down; it also floats over the page on newer iPhones.
    /// The bar at the top is drawn once, here, over every tab: a web page keeps its own underneath, in the same place, so
    /// nothing a page does while it loads can move what is on screen.
    private var tabs: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .top) {
                ForEach(pages.filter { opened.contains($0.id) }, id: \.id) { p in
                    Group {
                        if p.id == "character" { characterTab }
                        else {
                            WebPage(tab: WebTab(hash: p.id, key: key, shown: tab == p.id, picked: pick, asked: { settings = true }, signedOut: { Task { await load() } },
                                                go: { id in if pages.contains(where: { $0.id == id }) { open(id) } },
                                                cover: { on in if tab == p.id { covered = on } }))
                        }
                    }
                    .opacity(tab == p.id ? 1 : 0).allowsHitTesting(tab == p.id).accessibilityHidden(tab != p.id)
                }
                header.opacity(covered ? 0 : 1).allowsHitTesting(!covered).accessibilityHidden(covered)
            }
            if !typing && !covered { bar }
        }
        .background(Color.night.ignoresSafeArea())
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in typing = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in typing = false }
        .onChange(of: retail) { _, now in if !now, tab == "guide" { open("path") } }   // no guide on Forever
    }
    private func open(_ id: String) { opened.insert(id); tab = id; covered = false }

    private var bar: some View {
        HStack(spacing: 0) {
            ForEach(pages, id: \.id) { p in
                Button { open(p.id) } label: {
                    VStack(spacing: 3) {
                        Image(systemName: p.icon).font(.system(size: 19, weight: .medium)).frame(height: 24)
                        Text(p.title).font(.system(size: 10.5, weight: .semibold)).lineLimit(1)
                    }
                    .foregroundStyle(tab == p.id ? Color.gold : Color.dim)
                    .frame(maxWidth: .infinity, minHeight: 50).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityIdentifier("tab-\(p.title)").accessibilityAddTraits(tab == p.id ? .isSelected : [])
            }
        }
        .padding(.horizontal, 6).padding(.top, 1)
        .background(Color(hex: "#0f0b1a").ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Color.line.frame(height: 1) }
        .dynamicTypeSize(.large)
    }

    private var characterTab: some View {
        VStack(spacing: 0) {
            Color.clear.frame(height: 56)       // under the bar
            ScrollView {
                if Pairing.isDemo { demoNote }
                if let detail { CharacterPage(d: detail, picture: picture) }
                else if let error { Problem(text: error, retry: { Task { await load() } }) }
                else { ProgressView().tint(Color.gold).padding(.top, 160) }
            }
            .refreshable { await load() }
        }
        .background(Sky().ignoresSafeArea())
    }

    /// The same bar as the web pages' own (.top in app.css): 56 points, face, line, name, and how old the save is.
    private var header: some View {
        HStack(spacing: 10) {
            Menu {
                ForEach(list) { c in
                    Button { chosen = c.key; Task { await load() } } label: {
                        Label("\(c.name) · \(c.level.map(String.init) ?? "?")", systemImage: c.key == detail?.key ? "checkmark" : "person")
                    }
                }
            } label: {
                HStack(spacing: 10) {
                    Face(picture: picture, name: detail?.name ?? "✦")
                    VStack(alignment: .leading, spacing: 1) {
                        if !line.isEmpty { Text(line).font(.system(size: 11.5)).foregroundStyle(Color.muted) }
                        HStack(spacing: 5) {
                            Text(detail?.name ?? "altstar").font(.custom("Cinzel", size: 19).bold()).foregroundStyle(.white)
                            if list.count > 1 { Image(systemName: "arrowtriangle.down.fill").font(.system(size: 6)).foregroundStyle(Color.gold) }
                        }
                    }.lineLimit(1)
                }
            }
            .allowsHitTesting(list.count > 1)
            Spacer(minLength: 8)
            Button { settings = true } label: {
                HStack(spacing: 6) {
                    Circle().fill(fresh.1).frame(width: 6, height: 6)
                    Text(fresh.0).font(.system(size: 12, weight: .medium)).foregroundStyle(Color.muted)
                    Image(systemName: "gearshape").font(.system(size: 12)).foregroundStyle(Color.dim)
                }
                .padding(.horizontal, 11).frame(height: 30)
                .background(Capsule().fill(Color.surface)).overlay(Capsule().strokeBorder(Color.line))
                .frame(height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Settings").accessibilityValue(fresh.0)
        }
        .padding(.horizontal, 16).frame(height: 55).padding(.bottom, 1)   // the last point is the hairline, as on the web tabs
        .background(Color.night.ignoresSafeArea(edges: .top))
        .overlay(alignment: .bottom) { Color.line.frame(height: 1) }
        .dynamicTypeSize(.large)
    }
    /// The pill at the right: how old the save is, as the web pages say it. It opens Settings.
    private var fresh: (String, Color) {
        if Pairing.isDemo { return ("demo", .violet) }
        if offline { return ("saved copy", .ember) }
        guard let t = detail?.takenAt else { return (detail == nil ? "connecting" : "no save yet", .dim) }
        let s = max(0, Date.now.timeIntervalSince1970 - t)
        let text = s < 60 ? "just now" : s < 3600 ? "\(Int(s / 60)) min ago" : s < 86400 ? "\(Int(s / 3600)) h ago" : "\(max(1, Int((s / 86400).rounded()))) d ago"
        return (text, s > 7 * 86400 ? .ember : .good)
    }
    private var demoNote: some View {
        Button { pairing = true } label: {
            HStack(spacing: 8) {
                Text("This is a demo character.").foregroundStyle(Color.muted)
                Text("Connect yours").bold().foregroundStyle(Color.gold)
            }
            .font(.footnote).frame(maxWidth: .infinity, minHeight: 44)
            .background(Capsule().fill(Color.surface)).overlay(Capsule().stroke(Color.line2))
        }
        .padding(.horizontal, 16).padding(.top, 12)
    }
    private var line: String {
        guard let d = detail else { return "" }
        let what = "Level \(d.level.map(String.init) ?? "?") \(list.first { $0.key == d.key }?.class ?? "")".trimmingCharacters(in: .whitespaces)
        return [what, retail ? (list.first { $0.key == d.key }?.realm ?? "") : "WoW Forever"].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    func pick(_ key: String) {
        guard key != chosen else { return }
        chosen = key
        Task { await load() }
    }

    /// Another source (paired, disconnected, a new address): nothing from the last one may stay on screen.
    func connected() {
        list = []; detail = nil; picture = nil; error = nil; offline = false; chosen = ""
        Saved.forget()
        pairing = Server.needsPairing
        WidgetCenter.shared.reloadAllTimelines()
        Task {
            await WebTab.forget()
            opened = [tab]
            source += 1
            await load()
        }
    }

    private func openPairing() {
        if settings { afterSettings = { pairing = true }; settings = false } else { pairing = true }
    }

    private static func unreachable(_ error: Error) -> String {
        if Pairing.token != nil { return "Can't reach altstar.\n\(error.localizedDescription)\n\nCheck this phone's internet connection, then try again." }
        return "Can't reach your computer at \(Server.host).\n\(error.localizedDescription)\n\nIt has to be on, running altstar, and on the same network as this phone (or the same VPN). The address is in Settings."
    }

    func load() async {
        if loading || Server.needsPairing { return }
        loading = true
        let asked = chosen
        defer { loading = false; if chosen != asked { Task { await load() } } }   // someone else was picked meanwhile
        do {
            let from = Server.base.absoluteString
            let listData = try await Server.fetch("/api/characters")
            list = try JSONDecoder().decode(CharacterList.self, from: listData).characters
            guard let pick = Server.pick(list, key: chosen.isEmpty ? nil : chosen) else { error = "No characters yet. In game, type /altstar save."; return }
            let detailData = try await Server.fetch("/api/character/\(pick.key.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? pick.key)")
            let d = try JSONDecoder().decode(Detail.self, from: detailData)
            if detail?.key != d.key { picture = nil }
            detail = d; error = nil; offline = false      // the page first: its picture follows
            WidgetCenter.shared.reloadAllTimelines()
            var art: Data?, cutout = false
            if let p = d.cutout, let data = try? await Server.data(p), let cg = Picture.fit(data, max: 1200, crop: false) {
                picture = UIImage(cgImage: cg); art = data; cutout = true
            } else if let p = d.portrait, let data = try? await Server.data(p), let cg = Picture.fit(data, max: 1200) {
                picture = UIImage(cgImage: cg); art = data
            }
            Saved.keep(from: from, list: listData, detail: detailData, art: art, cutout: cutout)
        } catch let e as NSError where e.domain == "Companion" && e.code == 401 && Pairing.token != nil {
            Saved.forget()
            Pairing.token = nil                       // the account was deleted, or this phone was disconnected elsewhere
            if Server.needsPairing { openPairing() } else { self.error = "This phone was disconnected. Connect it again in Settings." }
        } catch {
            if detail == nil { self.error = Self.unreachable(error) } else { offline = true }
        }
    }
}

/// The last character shown, kept on the phone: the app opens on it at once with the right tabs, and still opens with no
/// connection. One character, one source; a new source forgets it.
enum Saved {
    private static func file(_ name: String) -> URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("last-\(name)")
    }
    private static let names = ["source", "list", "detail", "cutout", "portrait"]

    /// Read once, as the app starts. The picked character (`character` in the defaults) wins over the kept one.
    static let start: (list: [Summary], detail: Detail?, picture: UIImage?) = {
        guard !Server.needsPairing, (try? String(contentsOf: file("source"), encoding: .utf8)) == Server.base.absoluteString,
              let l = try? Data(contentsOf: file("list")), let list = try? JSONDecoder().decode(CharacterList.self, from: l).characters
        else { return ([], nil, nil) }
        let chosen = UserDefaults.standard.string(forKey: "character") ?? ""
        guard let d = try? Data(contentsOf: file("detail")), let detail = try? JSONDecoder().decode(Detail.self, from: d),
              chosen.isEmpty || chosen == detail.key
        else { return (list, nil, nil) }
        var picture: UIImage?
        if let data = try? Data(contentsOf: file("cutout")), let cg = Picture.fit(data, max: 1200, crop: false) { picture = UIImage(cgImage: cg) }
        else if let data = try? Data(contentsOf: file("portrait")), let cg = Picture.fit(data, max: 1200) { picture = UIImage(cgImage: cg) }
        return (list, detail, picture)
    }()

    static func keep(from source: String, list: Data, detail: Data, art: Data?, cutout: Bool) {
        Task.detached(priority: .utility) {
            struct Who: Decodable { let key: String }
            let was = (try? Data(contentsOf: file("detail"))).flatMap { try? JSONDecoder().decode(Who.self, from: $0) }?.key
            let now = (try? JSONDecoder().decode(Who.self, from: detail))?.key
            if was != now { for n in ["cutout", "portrait"] { try? FileManager.default.removeItem(at: file(n)) } }   // never one character's face on another
            try? Data(source.utf8).write(to: file("source"), options: .atomic)
            try? list.write(to: file("list"), options: .atomic)
            try? detail.write(to: file("detail"), options: .atomic)
            guard let art else { return }
            try? FileManager.default.removeItem(at: file(cutout ? "portrait" : "cutout"))
            try? art.write(to: file(cutout ? "cutout" : "portrait"), options: .atomic)
        }
    }
    static func forget() { for n in names { try? FileManager.default.removeItem(at: file(n)) } }
}

/// The header's round portrait, cropped as the web app does (faceX and faceCrop in app.js): the head is the middle of what
/// is drawn in the cutout's top fifth, and about a fifth of a standing figure.
struct Face: View {
    let picture: UIImage?
    let name: String
    private let box: CGFloat = 40
    var body: some View {
        ZStack {
            Circle().fill(RadialGradient(colors: [Color(red: 91 / 255, green: 58 / 255, blue: 168 / 255), Color(red: 35 / 255, green: 22 / 255, blue: 74 / 255)], center: UnitPoint(x: 0.5, y: 0.3), startRadius: 0, endRadius: 26))
            if let head { Image(uiImage: head).renderingMode(.original) }
            else { Text(String(name.prefix(1))).font(.custom("Cinzel", size: 18).bold()).foregroundStyle(Color.gold) }
        }
        .frame(width: box, height: box).clipShape(Circle())
        .overlay(Circle().strokeBorder(Color.gold.opacity(0.7), lineWidth: 1.5))
    }
    private var head: UIImage? {
        guard let picture, let cg = picture.cgImage else { return nil }
        let h = box * 3.6, w = h * picture.size.width / picture.size.height, x = Self.headX(cg)
        return UIGraphicsImageRenderer(size: CGSize(width: box, height: box)).image { _ in
            picture.draw(in: CGRect(x: box / 2 - x * w, y: -box / 20, width: w, height: h))
        }
    }
    static func headX(_ img: CGImage) -> CGFloat {
        let w = 80, h = max(1, 80 * img.height / img.width), rows = max(1, h / 5)
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return 0.5 }
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        var cols = [Int](repeating: 0, count: w)
        for i in 0 ..< w * rows where px[i * 4 + 3] > 128 { cols[i % w] += 1 }
        let all = cols.reduce(0, +); var n = 0
        guard all > 0, let at = cols.firstIndex(where: { n += $0; return n * 2 >= all }) else { return 0.5 }
        return CGFloat(at) / CGFloat(w)
    }
}

/// The app icon's tile, for screens with no character on them yet.
struct Mark: View {
    var size: CGFloat = 76
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(hex: "#251b46"), Color(hex: "#0e0920")], startPoint: .top, endPoint: .bottom)
            RadialGradient(colors: [Color.violet.opacity(0.75), .clear], center: .center, startRadius: 0, endRadius: size * 0.49)
            Star().fill(Color.goldFill).frame(width: size * 0.755, height: size * 0.755)
        }
        .frame(width: size, height: size).clipShape(RoundedRectangle(cornerRadius: size * 0.23, style: .continuous))
        .shadow(color: Color.violet.opacity(0.45), radius: size * 0.3)
        .accessibilityHidden(true)
    }
}

/// Mark, name and tagline: the top of the first screen and of Settings.
struct Brand: View {
    var size: CGFloat = 76
    var body: some View {
        VStack(spacing: 0) {
            Mark(size: size)
            Text("altstar").font(.cinzel(size * 0.47)).foregroundStyle(Color.ink).padding(.top, size * 0.2)
            Text("a little piece of another world.").font(.system(.body, design: .serif).italic()).foregroundStyle(Color.muted).padding(.top, 3)
        }
        .frame(maxWidth: .infinity)
    }
}

/// The app's buttons (.btn and .btn.gold in app.css).
struct Pill: ButtonStyle {
    var gold = false
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body.weight(.semibold)).foregroundStyle(gold ? Color.onGold : Color.ink)
            .padding(.horizontal, 24).frame(maxWidth: .infinity, minHeight: 48)
            .background { if gold { Capsule().fill(Color.goldFill) } else { Capsule().fill(Color.surface2) } }
            .overlay { if !gold { Capsule().strokeBorder(Color.line2) } }
            .opacity(enabled ? 1 : 0.5).scaleEffect(configuration.isPressed ? 0.97 : 1)
    }
}

struct Problem: View {
    let text: String
    let retry: () -> Void
    var body: some View {
        VStack(spacing: 20) {
            Mark()
            Text(text).font(.subheadline).multilineTextAlignment(.center).foregroundStyle(Color.muted)
            Button("Try again", action: retry).buttonStyle(Pill(gold: true)).fixedSize()
        }
        .padding(32).padding(.top, 80)
    }
}

// MARK: - The full companion (Build, Keys, Guide, Journal, Path) as the web app the server already serves

struct WebTab: UIViewRepresentable {
    let hash: String
    let key: String?
    var shown = true                          // the page on screen; the others are taken out of the window, so they stop working
    var top: CGFloat = 0                      // the status bar's height
    var picked: (String) -> Void = { _ in }   // a character chosen on the page: every tab follows
    var asked: () -> Void = {}                // the page's connection pill: the app's own Settings answer it (app/pair.js)
    var signedOut: () -> Void = {}            // the page found no connection: look again
    var go: (String) -> Void = { _ in }       // a link on the page to another tab (app.js `shell("tab")`)
    var cover: (Bool) -> Void = { _ in }      // a sheet or a story opened or closed on the page
    var failed: (String?) -> Void = { _ in }  // the page did not load, or did
    var again = 0                             // goes up to load it once more

    // One section of the companion web app, its own tab bar hidden (?app=): the native bar is the only one.
    var url: URL { url(for: key) }
    func url(for key: String?) -> URL {
        var c = URLComponents(url: Server.base, resolvingAgainstBaseURL: false)!
        c.path = "/"
        // app=2: this app draws the bar at the top itself (app.js hides the page's own from VoiceOver)
        c.queryItems = [URLQueryItem(name: "app", value: "2"), URLQueryItem(name: "inline", value: "1")] + (key.map { [URLQueryItem(name: "c", value: $0)] } ?? [])
        c.fragment = hash
        return c.url!
    }

    /// Holds the page. Out of the window a web view counts as hidden: it stops drawing and asking for news until it is back.
    final class Holder: UIView {
        let web: WKWebView
        init(_ w: WKWebView) { web = w; super.init(frame: .zero) }
        required init?(coder: NSCoder) { nil }
        func show(_ on: Bool) {
            if !on { web.removeFromSuperview() }
            else if web.superview == nil { web.frame = bounds; web.autoresizingMask = [.flexibleWidth, .flexibleHeight]; addSubview(web) }
        }
    }

    func makeUIView(context: Context) -> Holder {
        let config = WKWebViewConfiguration()
        config.userContentController.add(context.coordinator, name: "character")
        config.userContentController.addScriptMessageHandler(ShareBridge(), contentWorld: .page, name: "share")
        config.userContentController.add(context.coordinator, name: "connection")
        config.userContentController.add(context.coordinator, name: "tab")
        config.userContentController.add(context.coordinator, name: "chrome")
        config.allowsInlineMediaPlayback = true       // a story's clip plays in its slide (app/stories.js looks for `inline`)
        let v = WKWebView(frame: .zero, configuration: config)
        v.isOpaque = false
        v.backgroundColor = UIColor(red: 11 / 255, green: 8 / 255, blue: 20 / 255, alpha: 1)
        // The page fills the view from the very top of the screen and pads its own bar (--safe-top in app.css). Any other
        // setting adds the status bar's height a second time and lets the whole page sit too low or move.
        v.scrollView.contentInsetAdjustmentBehavior = .never
        v.scrollView.bounces = false                  // the page is a fixed frame with its own scroller; it refreshes itself
        v.scrollView.isScrollEnabled = false
        v.navigationDelegate = context.coordinator
        v.uiDelegate = context.coordinator
        context.coordinator.loaded = url
        context.coordinator.tab = self
        context.coordinator.hold(v)
        context.coordinator.setTop(top, in: v)
        Self.open(url, in: v)
        let h = Holder(v)
        h.show(shown)
        return h
    }
    func updateUIView(_ h: Holder, context: Context) {
        let v = h.web
        h.show(shown)
        context.coordinator.tab = self
        context.coordinator.setTop(top, in: v)
        if context.coordinator.loaded != url || context.coordinator.again != again {   // another character or server address, or "Try again"
            context.coordinator.loaded = url
            context.coordinator.again = again
            Self.open(url, in: v)
        }
    }
    func makeCoordinator() -> Coord { Coord() }

    /// The page signs in with the same token as the native screens, as the cookie the hosted app reads.
    static func open(_ url: URL, in v: WKWebView) {
        let store = v.configuration.websiteDataStore.httpCookieStore
        guard let t = Pairing.token, let host = Server.base.host,
              let cookie = HTTPCookie(properties: [.name: "companion", .value: t, .domain: host, .path: "/", .secure: "TRUE",
                                                   .expires: Date.now.addingTimeInterval(365 * 86400), .init("HttpOnly"): "TRUE"])
        else { v.load(URLRequest(url: url)); return }
        store.setCookie(cookie) { v.load(URLRequest(url: url)) }
    }

    /// Cookies, saved pages and pictures from the last source.
    static func forget() async {
        URLCache.shared.removeAllCachedResponses()
        await WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
    }

    /// Links that leave the companion (Wowhead items, full patch reports, target=_blank) open in Safari; a web view
    /// without these delegates drops them silently.
    final class Coord: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        var loaded: URL?
        var again = 0
        var tab: WebTab?
        private var top: CGFloat?
        private var watching: [NSObjectProtocol] = []

        /// The status bar's height, for this page and every page loaded after it.
        func setTop(_ t: CGFloat, in v: WKWebView) {
            // A first layout pass can report no status bar at all. The page's own measure (env() in app.css) is right
            // then, and a 0 from here would put its bar under the clock until the next pass.
            guard t > 0, t != top else { return }
            top = t
            let js = "document.documentElement.style.setProperty('--safe-top', '\(Double(t))px')"
            let c = v.configuration.userContentController
            c.removeAllUserScripts()
            c.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            // tapping a field with small text zooms the page in, and iOS leaves it there
            c.addUserScript(WKUserScript(source: "document.querySelector('meta[name=viewport]').content += ', maximum-scale=1'",
                                         injectionTime: .atDocumentEnd, forMainFrameOnly: true))
            v.evaluateJavaScript(js, completionHandler: nil)
        }
        /// Typing pushes the page up to show the field, and iOS can leave it there: put it back when the keyboard goes.
        func hold(_ v: WKWebView) {
            watching.append(NotificationCenter.default.addObserver(forName: UIResponder.keyboardDidHideNotification, object: nil, queue: .main) { [weak v] _ in
                v?.scrollView.setContentOffset(.zero, animated: false)
            })
        }
        deinit { watching.forEach(NotificationCenter.default.removeObserver) }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let key = message.body as? String, let tab else { return }
            if message.name == "connection" { return key == "settings" ? tab.asked() : tab.signedOut() }
            if message.name == "tab" { return tab.go(key) }
            if message.name == "chrome" { return tab.cover(key == "cover") }
            loaded = tab.url(for: key)   // this page has already switched itself
            tab.picked(key)
        }

        private func isCompanion(_ u: URL) -> Bool {
            u.host == Server.base.host && (u.port ?? 80) == (Server.base.port ?? 80)
        }
        private func openOutside(_ u: URL) -> Bool {
            guard let scheme = u.scheme?.lowercased(), ["http", "https"].contains(scheme) else { return false }
            UIApplication.shared.open(u)
            return true
        }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if action.navigationType == .linkActivated, let u = action.request.url, !isCompanion(u), openOutside(u) {
                return decisionHandler(.cancel)
            }
            decisionHandler(.allow)
        }
        // No answer from the server: the app says so and offers to try again, instead of an empty page.
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            if (error as NSError).code != NSURLErrorCancelled { tab?.failed(error.localizedDescription) }
        }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { tab?.failed(nil) }
        // iOS can stop a page that is out of sight to free memory; it comes back blank unless it is loaded again
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
        // target="_blank": no new window inside the app
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let u = action.request.url {
                if isCompanion(u) { webView.load(URLRequest(url: u)) } else { _ = openOutside(u) }
            }
            return nil
        }
    }
}

/// A web page in the app's frame: it fills the screen from the very top, and says so when it cannot load.
struct WebPage: View {
    let tab: WebTab
    @Environment(\.scenePhase) private var phase
    @State private var failed: String?
    @State private var again = 0
    private func page(below statusBar: CGFloat) -> WebTab {
        var t = tab
        t.top = statusBar; t.again = again
        t.failed = { why in if failed != why { failed = why } }
        return t
    }
    var body: some View {
        GeometryReader { g in page(below: g.safeAreaInsets.top).ignoresSafeArea(edges: .top) }
            .overlay {
                if let failed {
                    ScrollView {
                        Problem(text: "Can't load this page.\n\(failed)\n\nCheck this phone's internet connection, then try again.", retry: { again += 1 })
                            .frame(maxWidth: .infinity)
                    }
                    .background(Sky().ignoresSafeArea())
                }
            }
            .background(Color.night.ignoresSafeArea())
            .onChange(of: phase) { _, p in if p == .active, failed != nil { again += 1 } }   // back in the app: look again
    }
}

// MARK: - Settings

enum Links {
    static let privacy = URL(string: "https://realworldbuilder.github.io/wow-companion/privacy.html")!
    static let site = URL(string: "https://realworldbuilder.github.io/wow-companion/")!
    static let help = URL(string: "https://github.com/realworldbuilder/wow-companion/issues")!
    static let version = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? ""
    static let notice = "Made by a player. Not affiliated with or endorsed by Blizzard Entertainment. World of Warcraft is a trademark of Blizzard Entertainment, Inc."
}

struct Settings: View {
    @Environment(\.dismiss) private var dismiss
    let pair: () -> Void
    let done: () -> Void
    @State private var paired = Pairing.token != nil
    @State private var sure = false
    @State private var leaving = false
    @State private var busy = false
    private func leave() { Task { busy = true; await Pairing.leave(); dismiss(); done() } }
    @State private var problem: String?
    var body: some View {
        NavigationStack {
            Form {
                Section { Brand(size: 60).padding(.vertical, 4) }.listRowBackground(Color.clear)
                if !Server.hub.isEmpty {
                    Section {
                        if paired {
                            if Pairing.isDemo { Button("Connect my character") { pair() } }
                            Button(Pairing.isDemo ? "Leave the demo" : "Disconnect this phone") {
                                if Pairing.isDemo { leave() } else { leaving = true }
                            }
                            .confirmationDialog("Disconnect this phone?", isPresented: $leaving, titleVisibility: .visible) {
                                Button("Disconnect", role: .destructive) { leave() }
                            } message: { Text("Your characters stay online and on your computer. A new code from your computer connects it again.") }
                            if !Pairing.isDemo { Button("Delete everything stored online", role: .destructive) { sure = true } }
                        } else { Button("Connect with a code") { pair() } }
                    } header: { Text("Connection") } footer: {
                        if let problem { Text(problem).foregroundStyle(Color.ember) }
                        else { Text(!paired ? "Use a code from your computer to see your characters from anywhere." : Pairing.isDemo ? "You are looking at a demo character." : "Your computer sends your characters after each /reload or logout.") }
                    }
                    .listRowBackground(Color.surface)
                    .disabled(busy)
                    .confirmationDialog("Delete everything stored online?", isPresented: $sure, titleVisibility: .visible) {
                        Button("Delete everything", role: .destructive) {
                            Task {
                                busy = true; problem = nil
                                do { try await Pairing.eraseAll(); dismiss(); done() } catch { problem = "Could not delete it. \(error.localizedDescription)" }
                                busy = false
                            }
                        }
                    } message: { Text("Your characters stay on your computer. Every phone is disconnected.") }
                }
                if !paired { Section {
                    NavigationLink("Your computer's address") { OwnComputer { dismiss(); done() } }
                } footer: { Text("For running altstar on your own network, with nothing stored online.") }.listRowBackground(Color.surface) }
                Section {
                    Text("Touch and hold the Home Screen, tap Edit, then Add Widget, and choose altstar. It works on the Lock Screen and in StandBy too. Widgets refresh about every 15 minutes, and whenever you open this app.")
                        .font(.footnote).foregroundStyle(Color.muted)
                } header: { Text("Widgets") }.listRowBackground(Color.surface)
                Section {
                    Link("Privacy", destination: Links.privacy)
                    Link("Help and questions", destination: Links.help)
                } header: { Text("About") } footer: { Text("\(Links.notice)\n\naltstar \(Links.version)") }.listRowBackground(Color.surface)
            }
            .scrollContentBackground(.hidden).background(Sky().ignoresSafeArea())
            .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
        }
    }
}

/// The self-hosted way: the address of the computer running altstar.
struct OwnComputer: View {
    let done: () -> Void
    @State private var host = Server.ownHost
    var body: some View {
        Form {
            Section {
                TextField(Server.builtIn.isEmpty ? "192.168.1.20:4210" : Server.builtIn, text: $host)
                    .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled().accessibilityLabel("Address")
            } footer: {
                Text("Start altstar on the computer you play on. It prints this address. Your phone has to be on the same network, or the same VPN.\(Server.builtIn.isEmpty ? "" : " Leave it empty for the one built in.")")
            }.listRowBackground(Color.surface)
            Button("Save") { Server.ownHost = host; done() }
                .disabled(host.trimmingCharacters(in: .whitespaces).isEmpty && Server.builtIn.isEmpty && Server.ownHost.isEmpty)
                .listRowBackground(Color.surface)
        }
        .scrollContentBackground(.hidden).background(Sky().ignoresSafeArea())
        .navigationTitle("Your computer").navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: - Pairing

struct Pair: View {
    let canClose: Bool
    let done: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var problem: String?
    @State private var busy = false
    @State private var own = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if canClose { HStack { Spacer(); Button("Close") { dismiss() } } }
                Brand().padding(.top, canClose ? 0 : 28).padding(.bottom, 14)
                Text("Connect your character").font(.custom("Cinzel", size: 21, relativeTo: .title2).bold()).foregroundStyle(Color.ink)
                Text("Look around with a demo character, or type the code from the computer you play on. This command shows one:").foregroundStyle(Color.muted)
                Text("npx github:realworldbuilder/wow-companion connect").font(.system(.footnote, design: .monospaced)).foregroundStyle(Color.goldHi).textSelection(.enabled)
                    .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.surface, in: RoundedRectangle(cornerRadius: 10)).overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Color.line))
                TextField("ABCD-2345", text: $code)
                    .font(.system(.largeTitle, design: .rounded).bold()).multilineTextAlignment(.center)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled().accessibilityLabel("Code")
                    .padding(14).background(Color.surface, in: RoundedRectangle(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.line2))
                    .onChange(of: code) { _, v in
                        let c = String(v.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }.prefix(8))
                        let shown = c.count > 4 ? c.prefix(4) + "-" + c.dropFirst(4) : c
                        if shown != v { code = shown }
                    }
                if let problem { Text(problem).foregroundStyle(Color.ember).font(.callout) }
                Button { claim(code) } label: { Text(busy ? "Connecting…" : "Connect") }
                    .buttonStyle(Pill(gold: true)).disabled(busy || code.count != 9)
                Button { claim("DEMO") } label: { Text("Look around first") }
                    .buttonStyle(Pill()).disabled(busy)
                Text("Connecting stores a copy of your characters online so this phone can read them. You can delete it in Settings.").font(.footnote).foregroundStyle(Color.muted)
                VStack(alignment: .leading, spacing: 0) {
                    Button("Use my own computer's address instead") { own = true }.frame(minHeight: 44)
                    Link("How to set up your computer", destination: Links.site).frame(minHeight: 44)
                    Link("Privacy", destination: Links.privacy).frame(minHeight: 44)
                }.font(.footnote)
                Text(Links.notice).font(.caption2).foregroundStyle(Color.muted)
            }
            .padding(24)
        }
        .background(Sky().ignoresSafeArea())
        .sheet(isPresented: $own) {
            NavigationStack { OwnComputer { own = false; Pairing.token = nil; done() }.toolbar { Button("Cancel") { own = false } } }
        }
    }
    func claim(_ c: String) {
        busy = true; problem = nil
        Task { do { try await Pairing.claim(c); done() } catch { problem = error.localizedDescription }; busy = false }
    }
}

/// The night sky behind native screens: the web app's background (app.css body::before), in SwiftUI.
struct Sky: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 16 / 255, green: 11 / 255, blue: 29 / 255), .night, Color(red: 8 / 255, green: 6 / 255, blue: 15 / 255)], startPoint: .top, endPoint: .bottom)
            RadialGradient(colors: [Color.violet.opacity(0.16), .clear], center: UnitPoint(x: 0.5, y: -0.05), startRadius: 0, endRadius: 400)
        }
    }
}
