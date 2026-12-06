import { siteHeaders, siteOrigin, sitePathname, siteUrl } from "@lib/site"
import { mediaSrc, mediaTarget } from "../native/mediaUrl"

/** The site path a saved address stands for; a media address loads only on the device that made it. */
export const sitePath = (src: string): string => {
    const url = mediaTarget(src) ?? src
    if (!url.startsWith("http")) return url
    const origin = siteOrigin()
    return url.startsWith(`${origin}/`) ? url.slice(origin.length) : url
}

// The routes that serve files, and nothing else: the proxy sends the bearer, and any other path on the
// site may be an API method that an image in a message would call with the viewer's token.
const FILE_ROUTES = ["/files/", "/private/files/"]
// A site behind a gateway answers nothing without its own headers, which an <img> cannot send: its
// static assets go through the proxy too.
const GATED_ROUTES = [...FILE_ROUTES, "/assets/"]
const isGated = () => Object.keys(siteHeaders()).length > 0

/** Judged by the path the site will serve: "/files/../api/…" is not a file. */
const viaProxy = (path: string) => {
    const pathname = path.startsWith("/") ? sitePathname(path) : null
    return !!pathname && (isGated() ? GATED_ROUTES : FILE_ROUTES).some((route) => pathname.startsWith(route))
}

/** Site file path, or a saved address of one, → something an <img>, <video>, or <audio> can load. */
export const fileSrc = (url: string): string => {
    const path = sitePath(url)
    // In the browser the site is the page's own origin, and an <img> carries the session itself.
    if (!import.meta.env.VITE_NATIVE) return path
    // Site files go through the media proxy: it adds the bearer private ones need and keeps each on disk.
    // Loaded directly, the WebView's cache follows the site's headers, and bench sends none for /files/.
    return viaProxy(path) ? mediaSrc(path) : siteUrl(path)
}

export const useFileSrc = (url?: string): string | undefined => (url ? fileSrc(url) : undefined)
