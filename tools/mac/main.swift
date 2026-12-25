// Marea for Mac: one window showing the game, with its files inside the app. No browser, no server, no address bar.
import AppKit
import WebKit
import UniformTypeIdentifiers

let game = Bundle.main.resourceURL!.appendingPathComponent("game", isDirectory: true).standardizedFileURL
let movies = FileManager.default.urls(for: .moviesDirectory, in: .userDomainMask)[0].appendingPathComponent("Marea", isDirectory: true)

/// Serves the game's own files to its page as marea://game/...
final class Files: NSObject, WKURLSchemeHandler {
  let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json", "ttf": "font/ttf", "png": "image/png", "jpg": "image/jpeg", "glb": "model/gltf-binary"]
  var gone = Set<ObjectIdentifier>()
  func webView(_ w: WKWebView, start t: WKURLSchemeTask) {
    let id = ObjectIdentifier(t), url = t.request.url!, f = game.appendingPathComponent(url.path).standardizedFileURL
    gone.remove(id)
    DispatchQueue.global(qos: .userInitiated).async {
      let d = f.path.hasPrefix(game.path + "/") ? try? Data(contentsOf: f, options: .mappedIfSafe) : nil
      DispatchQueue.main.async {
        if self.gone.remove(id) != nil { return }
        let h = ["Content-Type": self.types[f.pathExtension] ?? "application/octet-stream", "Content-Length": String(d?.count ?? 0), "Cache-Control": "no-store",
          "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin"] // isolated pages get a finer clock, which even frame timing needs
        t.didReceive(HTTPURLResponse(url: url, statusCode: d == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: h)!)
        if let d { t.didReceive(d) }
        t.didFinish()
      }
    }
  }
  func webView(_ w: WKWebView, stop t: WKURLSchemeTask) { gone.insert(ObjectIdentifier(t)) }
}

/// Keys the page has already used come back up here. Swallowing them stops the alert beep, and stops Esc leaving full screen.
final class Window: NSWindow {
  override func keyDown(with e: NSEvent) {}
  override func noResponder(for s: Selector) {}
  override func cancelOperation(_ s: Any?) {}
}

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  var win: Window!, web: WKWebView!, awake: NSObjectProtocol?

  func applicationDidFinishLaunching(_ n: Notification) {
    let c = WKWebViewConfiguration()
    c.setURLSchemeHandler(Files(), forURLScheme: "marea")
    c.mediaTypesRequiringUserActionForPlayback = []
    c.userContentController.addUserScript(WKUserScript(source: "window.MAREA_APP = 'your Movies folder, in Marea';", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    #if TEST
    Probe.prepare(c)
    #endif
    let r = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900), h = min(r.height * 0.86, r.width * 0.86 * 9 / 16)
    win = Window(contentRect: NSRect(x: 0, y: 0, width: h * 16 / 9, height: h), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    web = WKWebView(frame: win.contentLayoutRect, configuration: c)
    web.navigationDelegate = self; web.uiDelegate = self
    web.underPageBackgroundColor = .black
    web.setValue(false, forKey: "drawsBackground")
    win.title = "Marea"; win.appearance = NSAppearance(named: .darkAqua); win.backgroundColor = .black
    win.contentView = web; win.contentMinSize = NSSize(width: 480, height: 320)
    win.collectionBehavior = [.fullScreenPrimary]; win.isReleasedWhenClosed = false; win.isRestorable = false; win.delegate = self; win.center()
    NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in if !e.modifierFlags.contains(.command) { NSCursor.setHiddenUntilMouseMoves(true) }; return e } // no pointer in the picture while driving
    awake = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled, .latencyCritical], reason: "Playing")
    #if TEST
    Probe.start(self)
    #else
    win.makeKeyAndOrderFront(nil); win.makeFirstResponder(web); NSApp.activate()
    if !UserDefaults.standard.bool(forKey: "windowed") { goFull() }
    load()
    #endif
  }
  func load(_ q: String = "") { web.load(URLRequest(url: URL(string: "marea://game/index.html" + q)!)) }
  func applicationSupportsSecureRestorableState(_ a: NSApplication) -> Bool { true }
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { true }
  // The game spaces its frames to the display it is on, so tell it when that changes.
  func rate() { if let hz = win?.screen?.maximumFramesPerSecond, hz > 0 { web?.evaluateJavaScript("window.MAREA_HZ = \(hz)") } }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { rate() }
  func windowDidChangeScreen(_ n: Notification) { rate() }
  func applicationDidChangeScreenParameters(_ n: Notification) { rate() }
  // macOS can refuse full screen while the app is still coming forward or another space is sliding, so ask until it takes.
  var moving = false, wantFull = false
  func goFull() {
    wantFull = true
    if win.styleMask.contains(.fullScreen) { wantFull = false; return }
    if !NSApp.isActive { return } // carries on in applicationDidBecomeActive
    if !moving { win.toggleFullScreen(nil) }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { if self.wantFull { self.goFull() } }
  }
  func applicationDidBecomeActive(_ n: Notification) { if wantFull { DispatchQueue.main.async { self.goFull() } } }
  func windowWillEnterFullScreen(_ n: Notification) { moving = true }
  func windowDidFailToEnterFullScreen(_ w: NSWindow) { moving = false }
  // Remember whether the player likes a window or the full screen.
  func windowDidEnterFullScreen(_ n: Notification) { moving = false; wantFull = false; UserDefaults.standard.set(false, forKey: "windowed"); win.makeFirstResponder(web) }
  func windowDidExitFullScreen(_ n: Notification) { if win.isVisible { UserDefaults.standard.set(true, forKey: "windowed") }; win.makeFirstResponder(web) }

  // The credits' links open in the normal browser. Only the game's own pages load in here.
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
    if a.shouldPerformDownload { decisionHandler(.download); return }
    let u = a.request.url, s = u?.scheme ?? ""
    if s == "marea" || s == "about" { decisionHandler(.allow); return }
    if a.navigationType == .linkActivated, s == "https", let u { NSWorkspace.shared.open(u) }
    decisionHandler(.cancel)
  }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
    if a.navigationType == .linkActivated, let u = a.request.url, u.scheme == "https" { NSWorkspace.shared.open(u) }
    return nil
  }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }

  // Hold the mouse while playing, so looking around never hits the edge of the screen.
  @objc(_webViewDidRequestPointerLock:completionHandler:) func lock(_ w: WKWebView, done: @escaping (Bool) -> Void) { done(win.isKeyWindow) }
  @objc(_webViewDidLosePointerLock:) func unlock(_ w: WKWebView) {}

  // Saved videos and photos go to Movies/Marea and never overwrite an older file.
  func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
  func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename n: String, completionHandler: @escaping @MainActor (URL?) -> Void) {
    try? FileManager.default.createDirectory(at: movies, withIntermediateDirectories: true)
    let b = (n as NSString).deletingPathExtension, x = (n as NSString).pathExtension
    var u = movies.appendingPathComponent(n), i = 2
    while FileManager.default.fileExists(atPath: u.path) { u = movies.appendingPathComponent("\(b)-\(i).\(x)"); i += 1 }
    completionHandler(u)
  }
  func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) {
    let a = NSAlert(); a.messageText = "The file could not be saved"; a.informativeText = e.localizedDescription; a.beginSheetModal(for: win)
  }
  @objc func showSaved() { try? FileManager.default.createDirectory(at: movies, withIntermediateDirectories: true); NSWorkspace.shared.open(movies) }
}

func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem { let m = NSMenu(title: title); items.forEach(m.addItem); let i = NSMenuItem(); i.submenu = m; return i }
func item(_ t: String, _ s: Selector, _ k: String = "", _ f: NSEvent.ModifierFlags = .command) -> NSMenuItem { let i = NSMenuItem(title: t, action: s, keyEquivalent: k); i.keyEquivalentModifierMask = f; return i }

let app = NSApplication.shared, delegate = App()
app.setActivationPolicy(.regular); app.delegate = delegate
let bar = NSMenu()
bar.addItem(menu("Marea", [item("About Marea", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(), item("Hide Marea", #selector(NSApplication.hide(_:)), "h"), .separator(), item("Quit Marea", #selector(NSApplication.terminate(_:)), "q")]))
bar.addItem(menu("File", [item("Show Saved Videos", #selector(App.showSaved), "o"), item("Close", #selector(NSWindow.performClose(_:)), "w")]))
bar.addItem(menu("View", [item("Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])]))
bar.addItem(menu("Window", [item("Minimise", #selector(NSWindow.performMiniaturize(_:)), "m")]))
app.mainMenu = bar
app.run()
