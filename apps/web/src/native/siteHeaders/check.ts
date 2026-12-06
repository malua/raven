import { APP_HEADERS } from "@lib/site"
import { headerProblemText, PickerError } from "../pickerErrors"
import { probeSite, type Site } from "../sites"
import { hasSiteHeaders, parseSiteHeaders, siteHeaderStore, type SiteHeaders } from "./store"

const PREFLIGHT_TIMEOUT_MS = 8000

/** The typed headers; a malformed line throws its message. */
export const readTypedHeaders = (text: string): SiteHeaders => {
    const parsed = parseSiteHeaders(text)
    if ("problem" in parsed) throw new Error(headerProblemText(parsed.problem))
    return parsed.headers
}

// The probe is native and knows no CORS; the app's own requests come from the WebView, and a gateway
// answers their preflight itself: the site never sees one, as it carries no headers. One request the
// app's way, asking for the headers the app's requests ask for, tells whether the gateway lets them by.
// The placeholder bearer only shapes the preflight: the site answers it 401, with its CORS headers.
const preflightHeaders = (headers: SiteHeaders) =>
    ({ ...headers, ...APP_HEADERS, "Content-Type": "application/json", Authorization: "Bearer preflight-check" })

const preflight = async (origin: string, headers: SiteHeaders): Promise<"ok" | "refused" | "timeout"> => {
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), PREFLIGHT_TIMEOUT_MS)
    try {
        await fetch(`${origin}/api/method/ping`, { headers: preflightHeaders(headers), credentials: "include", signal: abort.signal })
        return "ok"
    } catch {
        return abort.signal.aborted ? "timeout" : "refused"
    } finally {
        clearTimeout(timer)
    }
}

/** The site as it answers with these headers; a failure throws its PickerError. */
export const probeWith = async (origin: string, headers: SiteHeaders): Promise<Site> => {
    const gated = hasSiteHeaders(headers)
    const result = await probeSite(origin, undefined, { headers })
    // Behind a gateway, an answer that is not Raven's is the gateway's: its login page, or its refusal.
    if ("error" in result) throw new PickerError(gated && result.error === "not-raven" ? "gateway-refused" : result.error)
    if (!gated) return result.site
    const outcome = await preflight(result.site.url, headers)
    if (outcome !== "ok") throw new PickerError(outcome === "timeout" ? "unreachable" : "gateway-cors")
    return result.site
}

/** A saved site's headers, edited: kept only once the site answers with them. */
export const saveSiteHeaders = async (url: string, text: string) => {
    const headers = readTypedHeaders(text)
    await probeWith(url, headers)
    await siteHeaderStore.set(url, headers)
}
