import SwiftUI
import WebKit
import WidgetKit

@main
struct CompanionApp: App {
    var body: some Scene {
        WindowGroup { Root().preferredColorScheme(.dark).tint(.gold) }
    }
    init() {
        // the tab bar and nav bar in the app's night, gold for the chosen tab
        let tab = UITabBarAppearance()
        tab.configureWithDefaultBackground()
        tab.backgroundColor = UIColor(red: 14 / 255, green: 9 / 255, blue: 32 / 255, alpha: 0.72)
        UITabBar.appearance().standardAppearance = tab
        UITabBar.appearance().scrollEdgeAppearance = tab
        UITabBar.appearance().unselectedItemTintColor = UIColor(red: 119 / 255, green: 107 / 255, blue: 156 / 255, alpha: 1)
    }
}

struct Root: View {
    @AppStorage("character") private var chosen = ""
    @Environment(\.scenePhase) private var phase
    @State private var list: [Summary] = []
    @State private var detail: Detail?
    @State private var picture: UIImage?
    @State private var error: String?
    @State private var loading = false
    @State private var settings = false

    @State private var tab = "path"

    var body: some View {
        TabView(selection: $tab) {
            WebTab(hash: "path", key: detail?.key).webTab().tabItem { Label("Path", systemImage: "point.topleft.down.to.point.bottomright.curvepath") }.tag("path")

            NavigationStack {
                ScrollView {
                    if let detail { CharacterPage(d: detail, picture: picture) }
                    else if let error { Problem(text: error, retry: { Task { await load() } }) }
                    else { ProgressView().padding(.top, 160) }
                }
                .refreshable { await load() }
                .background(Sky().ignoresSafeArea())
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        Menu {
                            ForEach(list) { c in
                                Button { chosen = c.key; Task { await load() } } label: {
                                    Label("\(c.name) · \(c.level.map(String.init) ?? "?")", systemImage: c.key == detail?.key ? "checkmark" : "person")
                                }
                            }
                        } label: { Image(systemName: "person.2") }
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { settings = true } label: { Image(systemName: "gearshape") }
                    }
                }
                .toolbarBackground(Color.night, for: .navigationBar)
                .navigationBarTitleDisplayMode(.inline)
            }
            .tabItem { Label("Character", systemImage: "person.crop.square") }
            .tag("character")

            WebTab(hash: "build", key: detail?.key).webTab().tabItem { Label("Build", systemImage: "square.stack.3d.up") }.tag("build")
            WebTab(hash: "keys", key: detail?.key).webTab().tabItem { Label("Armory", systemImage: "shield.lefthalf.filled") }.tag("keys")
            if let g = detail?.game, g != "forever" {
                WebTab(hash: "guide", key: detail?.key).webTab().tabItem { Label("Guide", systemImage: "book.closed") }.tag("guide")
            }
            WebTab(hash: "journal", key: detail?.key).webTab().tabItem { Label("Journal", systemImage: "text.book.closed") }.tag("journal")
        }
        .sheet(isPresented: $settings) { Settings { Task { await load() } } }
        .task {
            #if DEBUG
            await WidgetShots.run()
            #endif
            await load()
        }
        .onChange(of: phase) { _, p in if p == .active { Task { await load() } } }
    }

    func load() async {
        if loading { return }
        loading = true; defer { loading = false }
        do {
            list = try await Server.characters()
            guard let pick = Server.pick(list, key: chosen.isEmpty ? nil : chosen) else { error = "No characters yet. In game, type /companion save."; return }
            let d = try await Server.character(pick.key)
            if let p = d.cutout, let data = try? await Server.data(p), let cg = Picture.fit(data, max: 1200, crop: false) {
                picture = UIImage(cgImage: cg)
            } else if let p = d.portrait, let data = try? await Server.data(p), let cg = Picture.fit(data, max: 1200) {
                picture = UIImage(cgImage: cg)
            } else if detail?.key != d.key { picture = nil }
            detail = d; error = nil
            WidgetCenter.shared.reloadAllTimelines()
        } catch {
            if detail == nil { self.error = "Can't reach \(Server.host).\n\(error.localizedDescription)\n\nIs Tailscale on, and the companion running on your computer?" }
        }
    }
}

struct Problem: View {
    let text: String
    let retry: () -> Void
    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "wifi.exclamationmark").font(.largeTitle).foregroundStyle(.secondary)
            Text(text).multilineTextAlignment(.center).foregroundStyle(.secondary)
            Button("Try again", action: retry).buttonStyle(.borderedProminent)
        }
        .padding(32).padding(.top, 80)
    }
}

// MARK: - The full companion (Build, Keys, Guide, Journal, Path) as the web app the server already serves

struct WebTab: UIViewRepresentable {
    let hash: String
    let key: String?

    // One section of the companion web app, its own tab bar hidden (?app=1): the native bar is the only one.
    var url: URL {
        var c = URLComponents(url: Server.base, resolvingAgainstBaseURL: false)!
        c.path = "/"
        c.queryItems = [URLQueryItem(name: "app", value: "1")] + (key.map { [URLQueryItem(name: "c", value: $0)] } ?? [])
        c.fragment = hash
        return c.url!
    }

    func makeUIView(context: Context) -> WKWebView {
        let v = WKWebView()
        v.isOpaque = false
        v.backgroundColor = UIColor(red: 14 / 255, green: 9 / 255, blue: 32 / 255, alpha: 1)
        v.scrollView.contentInsetAdjustmentBehavior = .always
        let refresh = UIRefreshControl()
        refresh.addAction(UIAction { [weak v] _ in v?.reload(); refresh.endRefreshing() }, for: .valueChanged)
        v.scrollView.refreshControl = refresh
        v.navigationDelegate = context.coordinator
        v.uiDelegate = context.coordinator
        context.coordinator.loaded = url
        v.load(URLRequest(url: url))
        return v
    }
    func updateUIView(_ v: WKWebView, context: Context) {
        if context.coordinator.loaded != url {   // another character, or another server address
            context.coordinator.loaded = url
            v.load(URLRequest(url: url))
        }
    }
    func makeCoordinator() -> Coord { Coord() }

    /// Links that leave the companion (Wowhead items, full patch reports, target=_blank) open in Safari; a web view
    /// without these delegates drops them silently.
    final class Coord: NSObject, WKNavigationDelegate, WKUIDelegate {
        var loaded: URL?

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
        // target="_blank": no new window inside the app
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let u = action.request.url {
                if isCompanion(u) { webView.load(URLRequest(url: u)) } else { _ = openOutside(u) }
            }
            return nil
        }
    }
}

extension WebTab {
    func webTab() -> some View {
        self.ignoresSafeArea(edges: .top).background(Color.night.ignoresSafeArea())
    }
}

// MARK: - Settings

struct Settings: View {
    @AppStorage(Server.hostKey) private var host = ""
    @Environment(\.dismiss) private var dismiss
    let done: () -> Void
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(Bundle.main.object(forInfoDictionaryKey: "CompanionHost") as? String ?? "100.x.y.z:4210", text: $host)
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                } header: { Text("Companion computer") } footer: {
                    Text("Address and port of the computer running WoW Companion. Leave empty for the built-in one. Widgets always use the built-in address.")
                }
                Section {
                    Text("Long-press the Home Screen → Edit → Add Widget → Companion. Lock Screen and StandBy work too. Widgets refresh about every 15 minutes, and whenever you open this app.")
                        .font(.footnote).foregroundStyle(.secondary)
                } header: { Text("Widgets") }
            }
            .navigationTitle("Settings")
            .toolbar { Button("Done") { dismiss(); done() } }
        }
    }
}

/// The night sky behind native screens: the web app's background (app.css body::before), in SwiftUI.
struct Sky: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 20 / 255, green: 12 / 255, blue: 44 / 255), .night, Color(red: 11 / 255, green: 7 / 255, blue: 25 / 255)], startPoint: .top, endPoint: .bottom)
            RadialGradient(colors: [Color.violet.opacity(0.34), .clear], center: UnitPoint(x: 0.1, y: -0.05), startRadius: 0, endRadius: 360)
            RadialGradient(colors: [Color(red: 196 / 255, green: 70 / 255, blue: 220 / 255).opacity(0.16), .clear], center: UnitPoint(x: 1.08, y: 0.4), startRadius: 0, endRadius: 320)
        }
    }
}
