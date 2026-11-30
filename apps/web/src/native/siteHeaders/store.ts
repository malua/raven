import { withSecure } from "../platform"

/**
 * Headers a site wants on every request from the app, on top of the app's own: for example the
 * service token of an access gateway in front of it. They are secrets: kept in the keychain and
 * never logged. They go only to the site's own origin, the same rule as the bearer.
 */
export type SiteHeaders = Record<string, string>

export type HeaderProblem = { line: number; reason: "format" | "reserved" | "duplicate" }

// RFC 9110 token characters, and a value of printable ASCII.
const NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
const VALUE = /^[\x20-\x7e]+$/
// Headers the app, the sdk or the HTTP stack set themselves, and the ones a WebView refuses to send
// (the Fetch standard's forbidden names): a site header must never replace or silently lose them.
const RESERVED = new Set([
    "accept", "accept-charset", "accept-encoding", "access-control-request-headers", "access-control-request-method",
    "authorization", "connection", "content-length", "content-type", "cookie", "cookie2", "date", "dnt", "expect",
    "host", "keep-alive", "origin", "range", "referer", "set-cookie", "te", "trailer", "transfer-encoding", "upgrade",
    "via", "x-frappe-csrf-token", "x-frappe-site-name", "x-http-method", "x-http-method-override", "x-method-override",
    "x-raven-app",
])
const isReserved = (name: string) => RESERVED.has(name.toLowerCase()) || /^(proxy-|sec-)/i.test(name)

const problemWith = (name: string, value: string, seen: Set<string>): HeaderProblem["reason"] | null => {
    if (!NAME.test(name) || !VALUE.test(value)) return "format"
    if (isReserved(name)) return "reserved"
    return seen.has(name.toLowerCase()) ? "duplicate" : null
}

/** Reads one `Name: value` per line, as typed in the picker; blank lines are skipped. */
export const parseSiteHeaders = (text: string): { headers: SiteHeaders } | { problem: HeaderProblem } => {
    const headers: SiteHeaders = {}
    const seen = new Set<string>()
    const lines = text.split(/\r?\n/)
    for (let index = 0; index < lines.length; index++) {
        if (!lines[index].trim()) continue
        const colon = lines[index].indexOf(":")
        const name = colon > 0 ? lines[index].slice(0, colon).trim() : ""
        const value = colon > 0 ? lines[index].slice(colon + 1).trim() : ""
        const reason = problemWith(name, value, seen)
        if (reason) return { problem: { line: index + 1, reason } }
        seen.add(name.toLowerCase())
        headers[name] = value
    }
    return { headers }
}

export const formatSiteHeaders = (headers: SiteHeaders): string =>
    Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join("\n")

export const hasSiteHeaders = (headers: SiteHeaders) => Object.keys(headers).length > 0

/** A stored value passes the same rules as typed text, or counts as none. */
const validStored = (value: unknown): SiteHeaders => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    const entries = Object.entries(value)
    if (!entries.every(([name, header]) => typeof header === "string")) return {}
    const parsed = parseSiteHeaders(formatSiteHeaders(value as SiteHeaders))
    return "headers" in parsed && Object.keys(parsed.headers).length === entries.length ? parsed.headers : {}
}

const key = (origin: string) => `raven.headers.${origin}`

export const siteHeaderStore = {
    /** The site's headers; none when it has none, or when they cannot be read. */
    async get(origin: string): Promise<SiteHeaders> {
        try {
            const { value } = await withSecure((p) => p.get({ key: key(origin) }))
            return validStored(JSON.parse(value))
        } catch {
            return {}
        }
    },
    /** No headers at all removes the entry. */
    async set(origin: string, headers: SiteHeaders) {
        if (!hasSiteHeaders(headers)) return siteHeaderStore.remove(origin)
        await withSecure((p) => p.set({ key: key(origin), value: JSON.stringify(headers) }))
    },
    async remove(origin: string) {
        await withSecure((p) => p.remove({ key: key(origin) })).catch(() => { })
    },
}

/** Once a site opens: typed headers are kept with it, and a site that now answers from another origin takes its headers along. */
export const keepSiteHeaders = async (url: string, headers: SiteHeaders, { typed, from }: { typed: boolean; from: string }) => {
    if (typed || url !== from) await siteHeaderStore.set(url, headers)
    if (url !== from) await siteHeaderStore.remove(from)
}
