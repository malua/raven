import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PickerError } from "../pickerErrors"
import { secure } from "../testing/secureStorage"
import { probeWith, readTypedHeaders, saveSiteHeaders } from "./check"

const site = { url: "https://a.com", name: "A", sitename: "a.com", clientId: "C", ravenVersion: "3.2.0" }
const probeSite = vi.hoisted(() => vi.fn())
vi.mock("../sites", () => ({ probeSite }))
vi.mock("capacitor-secure-storage-plugin", () => import("../testing/secureStorage"))

// The translate helper reads window.frappe; the node runner has no window.
beforeEach(() => { (globalThis as { window?: object }).window = {} })
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); secure.clear(); delete (globalThis as { window?: object }).window })

describe("probeWith", () => {
    it("checks nothing beyond the probe for a site without headers, and words its failures as before", async () => {
        const fetch = vi.spyOn(globalThis, "fetch")
        probeSite.mockResolvedValue({ site })
        expect(await probeWith("https://a.com", {})).toEqual(site)
        probeSite.mockResolvedValue({ error: "not-raven" })
        await expect(probeWith("https://a.com", {})).rejects.toEqual(new PickerError("not-raven"))
        expect(fetch).not.toHaveBeenCalled()
    })
    it("names the gateway when a site with headers does not answer as Raven", async () => {
        probeSite.mockResolvedValue({ error: "not-raven" })
        await expect(probeWith("https://a.com", { "X-Gate": "1" })).rejects.toEqual(new PickerError("gateway-refused"))
        probeSite.mockResolvedValue({ error: "unreachable" })
        await expect(probeWith("https://a.com", { "X-Gate": "1" })).rejects.toEqual(new PickerError("unreachable"))
    })
    it("asks, from the WebView, for every header the app's requests ask for, with credentials", async () => {
        probeSite.mockResolvedValue({ site })
        const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 401 }))
        expect(await probeWith("https://a.com", { "X-Gate": "1" })).toEqual(site)
        const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
        expect(url).toBe("https://a.com/api/method/ping")
        expect(init.credentials).toBe("include")
        expect(Object.keys(init.headers as object).sort()).toEqual(["Authorization", "Content-Type", "X-Gate", "X-Raven-App"])
    })
    it("names the gateway's CORS settings when the WebView's request is refused", async () => {
        probeSite.mockResolvedValue({ site })
        vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Load failed"))
        await expect(probeWith("https://a.com", { "X-Gate": "1" })).rejects.toEqual(new PickerError("gateway-cors"))
    })
    it("calls a request that never answers unreachable, not a CORS refusal", async () => {
        vi.useFakeTimers()
        probeSite.mockResolvedValue({ site })
        vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise((_resolve, reject) => {
            (init as RequestInit).signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
        }))
        const result = probeWith("https://a.com", { "X-Gate": "1" }).catch((e) => e)
        await vi.advanceTimersByTimeAsync(8000)
        expect(await result).toEqual(new PickerError("unreachable"))
    })
})

describe("saveSiteHeaders", () => {
    it("keeps edited headers only once the site answers with them", async () => {
        probeSite.mockResolvedValue({ error: "not-raven" })
        await expect(saveSiteHeaders("https://a.com", "X-Gate: 2")).rejects.toEqual(new PickerError("gateway-refused"))
        expect(secure.size).toBe(0)
        probeSite.mockResolvedValue({ site })
        vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"))
        await saveSiteHeaders("https://a.com", "X-Gate: 2")
        expect(secure.get("raven.headers.https://a.com")).toBe(JSON.stringify({ "X-Gate": "2" }))
    })
})

describe("readTypedHeaders", () => {
    it("throws the line that is wrong", () => {
        expect(() => readTypedHeaders("X-A: 1\nbad")).toThrow("Line 2")
        expect(readTypedHeaders("X-A: 1")).toEqual({ "X-A": "1" })
    })
})
