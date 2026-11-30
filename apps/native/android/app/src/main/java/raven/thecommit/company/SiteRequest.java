package raven.thecommit.company;

import com.getcapacitor.JSObject;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/** Native requests to the site: the headers the page passes, and the redirects they may follow. */
final class SiteRequest {
    private static final int MAX_REDIRECTS = 5;

    /** Called with each connection before it connects; throwing stops the request. */
    interface Opened {
        void opened(HttpURLConnection connection) throws IOException;
    }

    private SiteRequest() {}

    /** The string values of a JS object: request headers as the page passes them. */
    static Map<String, String> headers(JSObject object) {
        Map<String, String> values = new HashMap<>();
        if (object == null) return values;
        for (Iterator<String> keys = object.keys(); keys.hasNext(); ) {
            String key = keys.next();
            Object value = object.opt(key);
            if (value instanceof String) values.put(key, (String) value);
        }
        return values;
    }

    /**
     * Connects and follows redirects itself, which HttpURLConnection would do with every header on:
     * {@code siteOnly} (the bearer, the site's own headers) goes to the first URL's origin alone,
     * {@code always} (Range) to every hop. Returns the connection that answered, response code read.
     */
    static HttpURLConnection open(URL url, Map<String, String> siteOnly, Map<String, String> always, int connectMs, int readMs, Opened opened) throws IOException {
        String origin = origin(url);
        for (int hop = 0; ; hop++) {
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            try {
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(connectMs);
                connection.setReadTimeout(readMs);
                if (origin(url).equals(origin)) put(connection, siteOnly);
                put(connection, always);
                opened.opened(connection);
                URL next = redirect(url, connection, hop);
                if (next == null) return connection;
                connection.disconnect();
                url = next;
            } catch (IOException e) {
                connection.disconnect();
                throw e;
            }
        }
    }

    /** Where a redirect leads, or null to stop here: no redirect, too many, or a step down from https. */
    private static URL redirect(URL url, HttpURLConnection connection, int hop) throws IOException {
        int status = connection.getResponseCode();
        String location = connection.getHeaderField("Location");
        if (status < 300 || status > 399 || location == null || hop == MAX_REDIRECTS) return null;
        URL next = new URL(url, location);
        boolean allowed = "https".equals(next.getProtocol()) || ("http".equals(next.getProtocol()) && "http".equals(url.getProtocol()));
        return allowed ? next : null;
    }

    private static void put(HttpURLConnection connection, Map<String, String> headers) {
        for (Map.Entry<String, String> header : headers.entrySet()) connection.setRequestProperty(header.getKey(), header.getValue());
    }

    private static String origin(URL url) {
        int port = url.getPort() == -1 ? url.getDefaultPort() : url.getPort();
        return url.getProtocol().toLowerCase() + "://" + url.getHost().toLowerCase() + ":" + port;
    }
}
