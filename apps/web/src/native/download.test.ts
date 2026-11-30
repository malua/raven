import { afterEach, describe, expect, it } from "vitest"
import { setActiveSite, _resetActiveSite } from "@lib/site"
import { downloadHeaders, downloadName } from "./download"

afterEach(() => _resetActiveSite())

describe("downloadName", () => {
    it("is stable per path and safe on disk", () => {
        setActiveSite("https://a.com", () => "t")
        const name = downloadName("/private/files/a b.mp4?fid=1")
        expect(name).toBe(downloadName("/private/files/a b.mp4?fid=1"))
        expect(name).toMatch(/^media\/[0-9a-z]+\/a_b\.mp4$/)
        expect(downloadName("/private/files/other.mp4")).not.toBe(name)
        expect(downloadName("/files/..")).toMatch(/\/file$/)
        expect(downloadName("/files/.env")).toMatch(/\/env$/)
    })
    it("saves an API download under the name given, one folder per query", () => {
        setActiveSite("https://a.com", () => "t")
        const zip = (ids: string) => downloadName(`https://a.com/api/method/x.download?ids=${ids}`, "raven-files.zip")
        expect(zip("1")).toMatch(/^media\/[0-9a-z]+\/raven-files\.zip$/)
        expect(zip("1")).not.toBe(zip("2"))
        expect(downloadName("/files/a.png", "...")).toMatch(/\/a\.png$/)
    })
})

describe("downloadHeaders", () => {
    it("sends the site's headers with every file on the site, the bearer only with private files and API downloads", () => {
        setActiveSite("https://a.com", () => "t", { "X-Gate": "1" })
        expect(downloadHeaders("/files/a.png")).toEqual({ "X-Gate": "1" })
        expect(downloadHeaders("/private/files/a.png")).toEqual({ "X-Gate": "1", Authorization: "Bearer t" })
        expect(downloadHeaders("https://a.com/api/method/x.download", { fileName: "x.zip" })).toEqual({ "X-Gate": "1", Authorization: "Bearer t" })
    })
    it("sends nothing to another origin, and no bearer to a file route that resolves elsewhere", () => {
        setActiveSite("https://a.com", () => "t", { "X-Gate": "1" })
        expect(downloadHeaders("https://b.com/private/files/a.png")).toEqual({})
        expect(downloadHeaders("https://b.com/api/method/x", { fileName: "x.zip" })).toEqual({})
        expect(downloadHeaders("/private/files/../api/method/x")).toEqual({ "X-Gate": "1" })
    })
    it("sends what it always did for a site without headers", () => {
        setActiveSite("https://a.com", () => "t")
        expect(downloadHeaders("/files/a.png")).toEqual({})
        expect(downloadHeaders("/private/files/a.png")).toEqual({ Authorization: "Bearer t" })
    })
})
