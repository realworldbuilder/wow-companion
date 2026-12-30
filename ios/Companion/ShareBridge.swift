import UIKit
import WebKit

/// The Share button on a story (app/share.js) posts the finished picture here, and the phone's own share sheet takes it from
/// there. The page cannot do this itself: a web view on plain http has no navigator.share. Answers true if it was shared.
final class ShareBridge: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == Server.base.host,
              let body = message.body as? [String: Any], let text = body["image"] as? String,
              let data = Data(base64Encoded: text), UIImage(data: data) != nil,
              let web = message.webView, var top = web.window?.rootViewController else { return replyHandler(nil, "no picture to share") }
        while let next = top.presentedViewController { top = next }

        // a file, not a UIImage: apps get the JPEG as it was drawn. One name, so the next share replaces it.
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("Companion story.jpg")
        do { try data.write(to: file, options: .atomic) } catch { return replyHandler(nil, error.localizedDescription) }

        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        var answered = false                              // the sheet can report more than once; the page takes one answer
        sheet.completionWithItemsHandler = { _, done, _, _ in
            guard !answered else { return }
            answered = true
            replyHandler(done, nil)
        }
        sheet.popoverPresentationController?.sourceView = web
        top.present(sheet, animated: true)
    }
}
