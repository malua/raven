import { afterEach, describe, expect, it, vi } from "vitest"
import { secure } from "../testing/secureStorage"
import { formatSiteHeaders, keepSiteHeaders, parseSiteHeaders, siteHeaderStore } from "./store"

vi.mock("capacitor-secure-storage-plugin", () => import("../testing/secureStorage"))
afterEach(() => secure.clear())

describe("parseSiteHeaders", () => {
    it("reads one header per line, trimmed, skipping blank lines, and keeps colons in the value", () => {
        expect(parseSiteHeaders(" CF-Access-Client-Id : abc.access \n\nCF-Access-Client-Secret:s3:cr3t\r\n")).toEqual({
            headers: { "CF-Access-Client-Id": "abc.access", "CF-Access-Client-Secret": "s3:cr3t" },
        })
        expect(parseSiteHeaders("  \n")).toEqual({ headers: {} })
    })
    it("names the first line that is not a header", () => {
        expect(parseSiteHeaders("X-A: 1\nno colon")).toEqual({ problem: { line: 2, reason: "format" } })
        expect(parseSiteHeaders(": value")).toEqual({ problem: { line: 1, reason: "format" } })
        expect(parseSiteHeaders("X-A:")).toEqual({ problem: { line: 1, reason: "format" } })
        expect(parseSiteHeaders("Bad Name: 1")).toEqual({ problem: { line: 1, reason: "format" } })
        expect(parseSiteHeaders("X-A: café")).toEqual({ problem: { line: 1, reason: "format" } })
    })
    it("refuses headers the app, the sdk or the HTTP stack set, and the ones a WebView will not send", () => {
        for (const name of ["authorization", "X-Raven-App", "Accept", "X-Frappe-CSRF-Token", "Range", "Connection", "Upgrade", "Accept-Encoding", "Sec-Fetch-Mode", "Proxy-Authorization", "X-HTTP-Method-Override"]) {
            expect(parseSiteHeaders(`${name}: x`)).toEqual({ problem: { line: 1, reason: "reserved" } })
        }
    })
    it("refuses a repeat in any case", () => {
        expect(parseSiteHeaders("X-A: 1\nx-a: 2")).toEqual({ problem: { line: 2, reason: "duplicate" } })
    })
    it("round-trips through the text the picker shows", () => {
        const headers = { "X-A": "1", "X-B": "two words" }
        expect(parseSiteHeaders(formatSiteHeaders(headers))).toEqual({ headers })
    })
})

describe("siteHeaderStore", () => {
    it("keeps headers per site in secure storage, and reads none when missing", async () => {
        expect(await siteHeaderStore.get("https://a.com")).toEqual({})
        await siteHeaderStore.set("https://a.com", { "X-A": "1" })
        expect(secure.get("raven.headers.https://a.com")).toBe(JSON.stringify({ "X-A": "1" }))
        expect(await siteHeaderStore.get("https://a.com")).toEqual({ "X-A": "1" })
        expect(await siteHeaderStore.get("https://b.com")).toEqual({})
    })
    it("reads a stored value that breaks the typed rules as none", async () => {
        for (const stored of [{ "X-A": 1 }, ["X-A"], { Authorization: "Bearer x" }, { "Bad Name": "1" }, { "X-A": "line\nbreak" }, "text"]) {
            secure.set("raven.headers.https://c.com", JSON.stringify(stored))
            expect(await siteHeaderStore.get("https://c.com")).toEqual({})
        }
    })
    it("removes the entry when set to none, and on remove", async () => {
        await siteHeaderStore.set("https://a.com", { "X-A": "1" })
        await siteHeaderStore.set("https://a.com", {})
        expect(secure.has("raven.headers.https://a.com")).toBe(false)
        await siteHeaderStore.set("https://a.com", { "X-A": "1" })
        await siteHeaderStore.remove("https://a.com")
        expect(secure.has("raven.headers.https://a.com")).toBe(false)
    })
})

describe("keepSiteHeaders", () => {
    it("keeps typed headers with the site", async () => {
        await keepSiteHeaders("https://a.com", { "X-A": "1" }, { typed: true, from: "https://a.com" })
        expect(await siteHeaderStore.get("https://a.com")).toEqual({ "X-A": "1" })
    })
    it("leaves a saved site's headers alone when it opens where it was", async () => {
        const set = vi.spyOn(siteHeaderStore, "set")
        await keepSiteHeaders("https://a.com", { "X-A": "1" }, { typed: false, from: "https://a.com" })
        expect(set).not.toHaveBeenCalled()
        set.mockRestore()
    })
    it("moves them along when the site now answers from another origin", async () => {
        await siteHeaderStore.set("https://a.com", { "X-A": "1" })
        await keepSiteHeaders("https://www.a.com", { "X-A": "1" }, { typed: false, from: "https://a.com" })
        expect([...secure.keys()]).toEqual(["raven.headers.https://www.a.com"])
    })
})
