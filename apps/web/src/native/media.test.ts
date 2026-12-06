import { afterEach, describe, expect, it, vi } from "vitest"
import { setActiveSite, _resetActiveSite } from "@lib/site"
import { setMediaSession } from "./media"

const setSession = vi.hoisted(() => vi.fn(async () => { }))
vi.mock("./platform", () => ({ nativePlatform: () => "ios", nativePlugin: () => async () => ({ plugin: { setSession } }) }))

afterEach(() => _resetActiveSite())

describe("setMediaSession", () => {
    it("hands the proxy the site's origin, the bearer and the site's own headers", async () => {
        setActiveSite("https://a.com", () => "AT", { "X-Gate": "1" })
        await setMediaSession("AT")
        expect(setSession).toHaveBeenCalledWith({ origin: "https://a.com", token: "AT", headers: { "X-Gate": "1" } })
    })
})
