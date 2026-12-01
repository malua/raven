package raven.thecommit.company;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import io.socket.client.IO;
import io.socket.client.Socket;
import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * socket.io client for the bundled page. The WebView cannot send the site as its
 * Origin, which Frappe's realtime server requires; a native client can.
 */
@CapacitorPlugin(name = "RavenSocket")
public class RavenSocketPlugin extends Plugin {
    private Socket socket;
    // The client replaced on the same site, open but silenced until the new one connects (see retire()).
    private Socket retired;
    private IO.Options options;
    private String origin = "";
    private String siteName = "";
    private String connectedTarget = "";
    private boolean hasConnected = false;
    // The token of the session the socket signed in with, kept current by setToken.
    private String sessionToken = "";
    // The socket has neither connected nor failed yet.
    private boolean dialing = false;

    @PluginMethod
    public void connect(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("url required");
            return;
        }
        String target = url + "/" + call.getString("namespace", "") + "@" + call.getString("origin", "");
        String token = call.getString("token", "");
        boolean sameSession = socket != null && target.equals(connectedTarget) && token.equals(sessionToken);
        // A live socket of the same session only re-sends the connect event: a page loaded after it
        // came up needs that to flush its emits.
        if (sameSession && socket.connected()) {
            notifyListeners("connect", new JSObject());
            call.resolve();
            return;
        }
        // One still dialing gets its connect event when it connects.
        if (sameSession && dialing) {
            call.resolve();
            return;
        }
        // Anything else gets a new client: another session must not inherit the rooms and permissions
        // the server gave the old one, and a dead socket comes back now instead of after the backoff.
        boolean comingBack = sameSession && hasConnected;
        if (target.equals(connectedTarget)) retire();
        else close();
        connectedTarget = target;
        sessionToken = token;
        hasConnected = comingBack;
        dialing = true;
        origin = call.getString("origin", "");
        siteName = call.getString("namespace", "");
        options = new IO.Options();
        options.transports = new String[] { "websocket" };
        // IO.socket would otherwise hand back a manager it cached for this URL.
        options.forceNew = true;
        options.extraHeaders = headers(token);
        socket = IO.socket(URI.create(url + "/" + siteName), options);
        socket.on(Socket.EVENT_CONNECT, args -> {
            dialing = false;
            closeRetired();
            notifyListeners("connect", new JSObject());
            // Any connect after the first is a reconnect to the page, a revived socket of the same session included.
            if (hasConnected) notifyListeners("reconnect", new JSObject());
            hasConnected = true;
        });
        socket.on(Socket.EVENT_DISCONNECT, args -> notifyListeners("disconnect", new JSObject().put("reason", args.length > 0 ? String.valueOf(args[0]) : "")));
        socket.on(Socket.EVENT_CONNECT_ERROR, args -> {
            String message = args.length > 0 ? String.valueOf(args[0]) : "";
            dialing = false;
            Logger.warn("RavenSocket: connect error: " + message);
            notifyListeners("connect_error", new JSObject().put("message", message));
        });
        socket.onAnyIncoming(args -> {
            JSObject payload = new JSObject();
            payload.put("event", String.valueOf(args[0]));
            payload.put("args", new JSArray(Arrays.asList(args).subList(1, args.length)));
            notifyListeners("event", payload);
        });
        socket.connect();
        call.resolve();
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        close();
        call.resolve();
    }

    @PluginMethod
    public void emit(PluginCall call) {
        String event = call.getString("event");
        JSArray args = call.getArray("args", new JSArray());
        if (socket != null && event != null) {
            Object[] items = new Object[args.length()];
            for (int i = 0; i < items.length; i++) items[i] = args.opt(i);
            socket.emit(event, items);
        }
        call.resolve();
    }

    // The live connection stays authenticated; the next reconnect carries the new token.
    @PluginMethod
    public void setToken(PluginCall call) {
        sessionToken = call.getString("token", "");
        if (options != null) options.extraHeaders = headers(sessionToken);
        call.resolve();
    }

    private Map<String, List<String>> headers(String token) {
        Map<String, List<String>> headers = new HashMap<>();
        headers.put("Origin", Collections.singletonList(origin));
        headers.put("Authorization", Collections.singletonList("Bearer " + token));
        // What nginx sets in production: the site behind a host that is not the site name.
        headers.put("X-Frappe-Site-Name", Collections.singletonList(siteName));
        return headers;
    }

    /**
     * Frappe's realtime server drops a site's namespace when its last socket leaves; a socket still
     * signing in at that moment joins the dropped one, and no event reaches it again. So a client
     * replaced on the same site stays open, silenced, until the new one has connected. One replaced
     * before it is closed now: the client between them has connected or failed since.
     */
    private synchronized void retire() {
        if (socket == null) return;
        silence(socket);
        if (retired != null) retired.disconnect();
        retired = socket;
        socket = null;
    }

    private synchronized void closeRetired() {
        if (retired == null) return;
        retired.disconnect();
        retired = null;
    }

    private static void silence(Socket socket) {
        socket.off();
        socket.offAnyIncoming();
    }

    private void close() {
        connectedTarget = "";
        closeRetired();
        if (socket == null) return;
        silence(socket);
        socket.disconnect();
        socket = null;
    }
}
