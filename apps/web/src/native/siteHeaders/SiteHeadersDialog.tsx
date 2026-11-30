import { useEffect, useState } from "react"
import { Button } from "@components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@components/ui/dialog"
import _ from "@lib/translate"
import { failureText } from "../pickerErrors"
import type { Site } from "../sites"
import { saveSiteHeaders } from "./check"
import { formatSiteHeaders, siteHeaderStore } from "./store"
import { SiteHeadersField } from "./SiteHeadersField"

/** Loads a saved site's headers for editing; saving keeps them only once the site answers with them. */
const useHeadersEditor = (site: Site | null, onDone: () => void) => {
    // null until the stored headers are in: anything typed before would be replaced when they arrive.
    const [text, setText] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    useEffect(() => {
        setError(null)
        setText(null)
        if (site) siteHeaderStore.get(site.url).then((headers) => setText(formatSiteHeaders(headers)))
    }, [site])
    const save = async () => {
        if (!site || text === null) return
        setSaving(true)
        try {
            await saveSiteHeaders(site.url, text)
            onDone()
        } catch (e) {
            setError(failureText(e))
        } finally {
            setSaving(false)
        }
    }
    return { text, setText, error, saving, save }
}

/** Edits the request headers of a saved site; opened from the row's swipe actions. */
export const SiteHeadersDialog = ({ site, onClose }: { site: Site | null; onClose: () => void }) => {
    const { text, setText, error, saving, save } = useHeadersEditor(site, onClose)
    // A save on its way finishes first: closing then would keep headers the user turned away from.
    const close = () => { if (!saving) onClose() }
    return (
        <Dialog open={site !== null} onOpenChange={(open) => { if (!open) close() }}>
            {/* Near the top: the keyboard covers the lower half, and the page never resizes for it. */}
            <DialogContent showCloseButton={false} className="top-[calc(var(--inset-top)+1.5rem)] translate-y-0">
                <DialogHeader>
                    <DialogTitle className="text-xl font-semibold">{_("Request headers")}</DialogTitle>
                    <DialogDescription>{site && new URL(site.url).host}</DialogDescription>
                </DialogHeader>
                <form id="site-headers-form" onSubmit={(e) => { e.preventDefault(); save() }}>
                    <SiteHeadersField id="site-headers-edit" value={text ?? ""} onChange={setText} disabled={text === null || saving} />
                </form>
                {error && <p role="alert" className="text-p-sm text-ink-red-6">{error}</p>}
                <DialogFooter>
                    <Button type="button" variant="subtle" size="md" onClick={close} disabled={saving}>{_("Cancel")}</Button>
                    <Button type="submit" form="site-headers-form" variant="solid" size="md" loading={saving} disabled={text === null}>{_("Save")}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
