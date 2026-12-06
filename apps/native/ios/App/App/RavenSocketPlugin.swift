import Foundation
import Capacitor
import SocketIO

/// socket.io client for the bundled page. The WebView cannot send the site as its
/// Origin, which Frappe's realtime server requires; a native client can.
@objc(RavenSocketPlugin)
public class RavenSocketPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RavenSocketPlugin"
    public let jsName = "RavenSocket"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "emit", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setToken", returnType: CAPPluginReturnPromise),
    ]

    private var manager: SocketManager?
    private var socket: SocketIOClient?
    // The client replaced on the same site, open but silenced until the new one connects (see retire()).
    // Touched on the main queue only, where the socket's handlers run.
    private var retired: SocketManager?
    private var origin = ""
    private var siteName = ""
    private var hasConnected = false
    private var connectedTarget = ""
    // The token of the session the socket signed in with, kept current by setToken.
    private var sessionToken = ""
    // The socket has neither connected nor failed yet.
    private var dialing = false

    @objc func connect(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString) else {
            call.reject("url required")
            return
        }
        let target = urlString + "/" + (call.getString("namespace") ?? "") + "@" + (call.getString("origin") ?? "")
        let token = call.getString("token") ?? ""
        let sameSession = socket != nil && target == connectedTarget && token == sessionToken
        // A live socket of the same session only re-sends the connect event: a page loaded after it
        // came up needs that to flush its emits.
        if sameSession, socket?.status == .connected {
            notifyListeners("connect", data: [:])
            call.resolve()
            return
        }
        // One still dialing gets its connect event when it connects.
        if sameSession, dialing {
            call.resolve()
            return
        }
        // Anything else gets a new client: another session must not inherit the rooms and permissions
        // the server gave the old one, and a dead socket comes back now instead of after the backoff.
        let comingBack = sameSession && hasConnected
        if target == connectedTarget { retire() } else { close() }
        connectedTarget = target
        sessionToken = token
        hasConnected = comingBack
        dialing = true
        origin = call.getString("origin") ?? ""
        siteName = call.getString("namespace") ?? ""
        // Default reconnect waits (10 s, growing to 30 s) outlive the page's health check after a background.
        let manager = SocketManager(socketURL: url, config: [.log(false), .forceWebsockets(true), .reconnectWait(1), .reconnectWaitMax(5), .extraHeaders(headers(token))])
        let socket = manager.socket(forNamespace: "/" + siteName)
        socket.on(clientEvent: .connect) { [weak self] _, _ in
            guard let self = self else { return }
            self.dialing = false
            self.closeRetired()
            self.notifyListeners("connect", data: [:])
            // Swift's .reconnect fires when reconnecting starts; the manager's "reconnect" means it succeeded.
            if self.hasConnected { self.notifyListeners("reconnect", data: [:]) }
            self.hasConnected = true
        }
        socket.on(clientEvent: .disconnect) { [weak self] data, _ in self?.notifyListeners("disconnect", data: ["reason": "\(data.first ?? "")"]) }
        socket.on(clientEvent: .error) { [weak self] data, _ in
            CAPLog.print("RavenSocket: connect error: \(data)")
            self?.dialing = false
            self?.notifyListeners("connect_error", data: ["message": "\(data)"])
        }
        socket.onAny { [weak self] event in
            // onAny also reports the client's own lifecycle events; only server events are forwarded.
            if SocketClientEvent(rawValue: event.event) != nil { return }
            self?.notifyListeners("event", data: ["event": event.event, "args": event.items ?? []])
        }
        self.manager = manager
        self.socket = socket
        socket.connect()
        call.resolve()
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        close()
        call.resolve()
    }

    @objc func emit(_ call: CAPPluginCall) {
        if let socket = socket, let event = call.getString("event") {
            let items = (call.getArray("args") ?? []).compactMap { $0 as? SocketData }
            socket.emit(event, with: items, completion: nil)
        }
        call.resolve()
    }

    // The live connection stays authenticated; the next reconnect carries the new token.
    @objc func setToken(_ call: CAPPluginCall) {
        sessionToken = call.getString("token") ?? ""
        manager?.setConfigs([.extraHeaders(headers(sessionToken))])
        call.resolve()
    }

    private func headers(_ token: String) -> [String: String] {
        // X-Frappe-Site-Name is what nginx sets in production: the site behind a host that is not the site name.
        ["Origin": origin, "Authorization": "Bearer \(token)", "X-Frappe-Site-Name": siteName]
    }

    /// Frappe's realtime server drops a site's namespace when its last socket leaves; a socket still
    /// signing in at that moment joins the dropped one, and no event reaches it again. So a client
    /// replaced on the same site stays open, silenced, until the new one has connected. One replaced
    /// before it is closed now: the client between them has connected or failed since.
    private func retire() {
        silence()
        let replaced = manager
        DispatchQueue.main.async {
            self.retired?.disconnect()
            self.retired = replaced
        }
        socket = nil
        manager = nil
    }

    private func closeRetired() {
        retired?.disconnect()
        retired = nil
    }

    // removeAllHandlers leaves the onAny handler in place.
    private func silence() {
        socket?.removeAllHandlers()
        socket?.onAny { _ in }
    }

    private func close() {
        connectedTarget = ""
        silence()
        manager?.disconnect()
        socket = nil
        manager = nil
        DispatchQueue.main.async { self.closeRetired() }
    }
}
