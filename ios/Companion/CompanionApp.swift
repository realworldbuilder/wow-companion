import SwiftUI
import WebKit
import WidgetKit

@main
struct CompanionApp: App {
    var body: some Scene {
        WindowGroup { Root().preferredColorScheme(.dark).tint(.gold) }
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

    var body: some View {
        TabView {
            NavigationStack {
                ScrollView {
                    if let detail { CharacterPage(d: detail, picture: picture) }
                    else if let error { Problem(text: error, retry: { Task { await load() } }) }
                    else { ProgressView().padding(.top, 160) }
                }
                .refreshable { await load() }
                .background(Color.night.ignoresSafeArea())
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

            WebTab()
                .ignoresSafeArea(edges: .top)
                .background(Color.night.ignoresSafeArea())
                .tabItem { Label("Companion", systemImage: "book.closed") }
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
            if let p = d.portrait, let data = try? await Server.data(p), let cg = Picture.fit(data, max: 1200) {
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
    func makeUIView(context: Context) -> WKWebView {
        let v = WKWebView()
        v.isOpaque = false
        v.backgroundColor = UIColor(red: 11 / 255, green: 13 / 255, blue: 20 / 255, alpha: 1)
        v.scrollView.contentInsetAdjustmentBehavior = .always
        v.allowsBackForwardNavigationGestures = true
        let refresh = UIRefreshControl()
        refresh.addAction(UIAction { [weak v] _ in v?.reload(); refresh.endRefreshing() }, for: .valueChanged)
        v.scrollView.refreshControl = refresh
        v.load(URLRequest(url: Server.base))
        context.coordinator.host = Server.host
        return v
    }
    func updateUIView(_ v: WKWebView, context: Context) {
        if context.coordinator.host != Server.host {
            context.coordinator.host = Server.host
            v.load(URLRequest(url: Server.base))
        }
    }
    func makeCoordinator() -> Coord { Coord() }
    final class Coord { var host = "" }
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
