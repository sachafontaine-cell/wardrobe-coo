// iPhone only: a page that says "add me to your Home Screen" in place of the app.
// iOS keeps a Home Screen app's storage apart from Safari's, and may clear Safari's after a
// week away. A closet started in Safari would seem to vanish, so the app only opens from
// its icon. On a computer or an Android phone it opens anywhere.
import { useState } from 'preact/hooks'
import { Crest } from './ui'

export interface Where { ios: boolean; standalone: boolean; safari: boolean }

export function whereAmI(ua: string, platform: string, touch: number, standalone: boolean): Where {
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  const ios = /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && touch > 1)
  const safari = ios && /Version\/[\d.]+.*Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA|DuckDuckGo|FBAN|FBAV|Instagram/.test(ua)
  return { ios, standalone, safari }
}

export const here = (): Where => whereAmI(navigator.userAgent, navigator.platform, navigator.maxTouchPoints,
  (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches)

const Glyph = ({ d, label }: { d: string; label: string }) => (
  <svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label={label}><path d={d} /></svg>
)
const ShareIcon = () => <Glyph label="Share" d="M12 15V3 M8 7l4-4 4 4 M7 11H5v10h14V11h-2" />

export function Install({ safari }: { safari: boolean }) {
  const [copied, setCopied] = useState('')
  const url = location.origin + location.pathname
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied('Copied ✓') } catch { setCopied('Press and hold the link to copy it') } }
  return (
    <div class="shell">
      <div class="main stack" style={{ gap: 18 }}>
        <div class="row"><Crest /><h1 class="title grow">Jean-Marie's Wardrobe</h1></div>
        {safari ? <>
          <div class="headline">Add it to your Home Screen</div>
          <ol class="steps install">
            <li>Tap the menu button beside the address, then <b>Share</b>. If you already see <ShareIcon />, tap that.</li>
            <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
            <li>Keep <b>Open as Web App</b> on, and tap <b>Add</b>.</li>
            <li>Open <b>JM Wardrobe</b> from your Home Screen.</li>
          </ol>
          <div class="muted">Your closet is saved inside that app, so it always opens from its icon.</div>
        </> : <>
          <div class="headline">Open this page in Safari</div>
          <ol class="steps install">
            <li><button class="link" style={{ fontSize: 17 }} onClick={copy}>{copied || 'Copy the link'}</button></li>
            <li>Open <b>Safari</b> and paste it in the address bar.</li>
          </ol>
          <div class="muted" style={{ wordBreak: 'break-all', userSelect: 'text', WebkitUserSelect: 'text' }}>{url}</div>
        </>}
      </div>
    </div>
  )
}
