import XCTest

/// Uses the app as a player does, on a simulator: every tab scrolled, typed in and come back to. The bar at the top has to
/// stay exactly where it was. A picture of each step lands in SCREENS_OUT. ios/screens.sh runs it.
final class Screens: XCTestCase {
    private let app = XCUIApplication()
    private let out = ProcessInfo.processInfo.environment["SCREENS_OUT"] ?? "/tmp/altstar-screens"
    private var home: CGFloat?                       // where the name in the bar stood first

    override func setUp() {
        continueAfterFailure = true
        app.launchArguments = ["-companionHost", "127.0.0.1:4557", "-character", ""]
        app.launch()
    }

    private func shot(_ name: String) {
        try? FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(out)/\(name).png"))
    }
    private func note(_ line: String) {                        // bars.txt: where the bar stood at each step
        let u = URL(fileURLWithPath: "\(out)/bars.txt")
        try? (((try? String(contentsOf: u, encoding: .utf8)) ?? "") + line + "\n").write(to: u, atomically: true, encoding: .utf8)
    }
    /// The bar's own button: "Level 46 Hunter · WoW Forever, Wayfarer".
    private func bar(_ who: String) -> CGFloat? {
        let b = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Level' AND label CONTAINS[c] %@", who)).firstMatch
        return b.exists ? b.frame.midY : nil
    }
    /// The strip under the clock, small and grey: a zoomed or shifted page keeps its button's frame but not its looks.
    private func header() -> [UInt8] {
        let image = XCUIScreen.main.screenshot().image.cgImage!, w = image.width, k = CGFloat(w) / app.frame.width
        let strip = image.cropping(to: CGRect(x: 0, y: 66 * k, width: CGFloat(w), height: 46 * k))!
        var px = [UInt8](repeating: 0, count: 200 * 23)
        px.withUnsafeMutableBytes {
            CGContext(data: $0.baseAddress, width: 200, height: 23, bitsPerComponent: 8, bytesPerRow: 200, space: CGColorSpaceCreateDeviceGray(),
                      bitmapInfo: CGImageAlphaInfo.none.rawValue)!.draw(strip, in: CGRect(x: 0, y: 0, width: 200, height: 23))
        }
        return px
    }
    private func check(_ who: String, _ step: String) {
        shot(step)
        guard let y = bar(who) else { return XCTFail("\(step): no bar") }
        note("\(step) \(y)")
        if let home { XCTAssertEqual(y, home, accuracy: 1.5, "\(step): the bar moved") } else { home = y }
    }
    private func open(_ tab: String) {
        let own = app.buttons["tab-\(tab)"], b = app.tabBars.buttons[tab]      // the app's own bar; before 30 Dec 2026 the system's
        if own.exists { own.tap() }
        else if b.waitForExistence(timeout: 3) { b.tap() }
        else if app.tabBars.buttons["More"].exists {
            app.tabBars.buttons["More"].tap(); sleep(1)
            if app.staticTexts[tab].exists { app.staticTexts[tab].firstMatch.tap() }
        } else { XCTFail("no tab \(tab)") }
        sleep(3)
    }
    private func drag(_ from: Double, _ to: Double) {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: from)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: to)))
        sleep(1)
    }
    private func walk(_ who: String, _ tabs: [String], _ prefix: String) {
        for t in tabs {
            open(t)
            if t == "Build" {                        // the page fills itself: nobody should have to touch it first
                let t0 = Date(), filled = app.webViews.staticTexts["Loadouts"].waitForExistence(timeout: 15)
                note("\(prefix)-Build filled \(filled) after \(Int(Date().timeIntervalSince(t0)))s more")
                XCTAssertTrue(filled, "Build stayed empty")
            }
            check(who, "\(prefix)-\(t)-1-open")
            drag(0.8, 0.2)
            check(who, "\(prefix)-\(t)-2-scrolled")
            drag(0.09, 0.6)                          // a pull on the bar itself
            check(who, "\(prefix)-\(t)-3-pulled")
            drag(0.3, 0.9); drag(0.3, 0.9)
            check(who, "\(prefix)-\(t)-4-back")
        }
    }

    func testForever() {
        sleep(6)
        walk("Wayfarer", ["Path", "Character", "Build", "Armory", "Journal"], "forever")
        // typing in the Journal, then every tab again
        let compose = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Add a note'")).firstMatch
        if compose.waitForExistence(timeout: 3) {
            compose.tap(); sleep(1); shot("forever-compose")
            let before = header()
            let field = app.webViews.textViews.firstMatch
            if field.waitForExistence(timeout: 3) {
                field.tap(); sleep(1); field.typeText("A quiet night"); shot("forever-typing")
                XCTAssertTrue(app.keyboards.firstMatch.exists, "no keyboard")
                let done = app.toolbars.buttons["Done"]
                if done.exists { done.tap() } else { app.toolbars.buttons.allElementsBoundByIndex.last?.tap() }
                sleep(2)
                let off = zip(before, header()).map { abs(Int($0) - Int($1)) }.reduce(0, +) / before.count
                note("forever-typed header differs by \(off)")
                XCTAssertLessThanOrEqual(off, 2, "the page did not come back after typing")
            } else { XCTFail("no note field") }
        } else { XCTFail("no note") }
        check("Wayfarer", "forever-typed")
        for t in ["Path", "Armory", "Path"] { open(t); check("Wayfarer", "forever-again-\(t)") }
        XCUIDevice.shared.press(.home); sleep(2); app.activate(); sleep(3)
        check("Wayfarer", "forever-after-home")
    }

    func testRetail() {
        app.terminate(); app.launchArguments = ["-companionHost", "127.0.0.1:4557", "-character", "Alaranarises-Azgalor"]; app.launch()
        sleep(6)
        walk("Alaranarises", ["Week", "Character", "Build", "Armory", "Guide", "Journal"], "retail")
        open("Character")
        app.buttons["Settings"].firstMatch.tap(); sleep(2); shot("settings")
    }
}
