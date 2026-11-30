import { Textarea } from "@components/ui/textarea"
import _ from "@lib/translate"

type Props = { id: string; value: string; onChange: (value: string) => void; autoFocus?: boolean; disabled?: boolean }

/** The site's own request headers as typed: one `Name: value` per line (parseSiteHeaders). */
export const SiteHeadersField = ({ id, value, onChange, autoFocus, disabled }: Props) => (
    <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm text-ink-gray-6">{_("Request headers")}</label>
        <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} disabled={disabled} rows={2} placeholder="Name: value"
            autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} className="font-mono text-sm" />
        <p className="text-xs text-ink-gray-5">{_("Sent with every request to this site, for a gateway in front of it. One per line.")}</p>
    </div>
)
