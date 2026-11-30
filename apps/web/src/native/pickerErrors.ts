import _ from "@lib/translate"
import type { HeaderProblem } from "./siteHeaders/store"
import type { ProbeResult, Site } from "./sites"

type ProbeError = Exclude<ProbeResult, { site: Site }>["error"]
/** Failures of a site with request headers: the gateway in front of it is the likely cause. */
type GatewayError = "gateway-refused" | "gateway-cors"

/** A failure the picker words itself; anything else shows the thrown message as is. */
export class PickerError extends Error {
    constructor(readonly kind: ProbeError | GatewayError | "no-address") { super(kind) }
}

/** The picker's wording for a failure; a thrown message is shown as is. */
export const pickerErrorText = (error: PickerError | string): string => {
    if (typeof error === "string") return error
    switch (error.kind) {
        case "no-address": return _("Enter a site address.")
        case "unreachable": return _("Could not reach this site.")
        case "not-raven": return _("This does not look like a Raven site.")
        case "site-too-old": return _("This site runs an older Raven. Ask its admin to update.")
        case "no-client": return _("This site has no OAuth client for the app. Ask its admin to set one up in Raven Settings.")
        case "gateway-refused": return _("The gateway in front of this site did not let the app through. Check the request headers, and that the address is the one the gateway protects.")
        case "gateway-cors": return _("The site answers, but the gateway in front of it blocks the app's requests. Its CORS settings must allow the app and these headers.")
    }
}

export const headerProblemText = ({ line, reason }: HeaderProblem): string => {
    switch (reason) {
        case "format": return _("Line {0} of the request headers is not in the form Name: value.", [String(line)])
        case "reserved": return _("Line {0} sets a header the app sends itself.", [String(line)])
        case "duplicate": return _("Line {0} repeats a header.", [String(line)])
    }
}

/** The message a failed action shows: the picker's own wording, or what was thrown. */
export const failureText = (e: unknown): string =>
    pickerErrorText(e instanceof PickerError ? e : String((e as { message?: string })?.message ?? e))
