// iPhone only: how to add the app to the Home Screen, and why it matters there.
// iOS keeps a Home Screen app's storage apart from Safari's, and may clear Safari's after a
// week away. So the app opens anywhere, but asks to be on the Home Screen before anything
// that would be lost: photographing clothes or pasting the Gemini key.
import { useState } from 'preact/hooks'
import { Sheet } from './ui'

export interface Where { ios: boolean; standalone: boolean; safari: boolean }

export function whereAmI(ua: string, platform: string, touch: number, standalone: boolean): Where {
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  const ios = /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && touch > 1)
  const safari = ios && /Version\/[\d.]+.*Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA|DuckDuckGo|FBAN|FBAV|Instagram/.test(ua)
  return { ios, standalone, safari }
}

declare const __TEST_PHONE__: boolean
export const here = (): Where => typeof __TEST_PHONE__ !== 'undefined' && __TEST_PHONE__ ? { ios: true, standalone: location.search.includes('icon'), safari: true } : whereAmI(navigator.userAgent, navigator.platform, navigator.maxTouchPoints,
  (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches)

const Glyph = ({ d, label }: { d: string; label: string }) => (
  <svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label={label}><path d={d} /></svg>
)
const ShareIcon = () => <Glyph label="Share" d="M12 15V3 M8 7l4-4 4 4 M7 11H5v10h14V11h-2" />

export function HomeSheet({ safari, onClose, onAnyway }: { safari: boolean; onClose: () => void; onAnyway: () => void }) {
  const [copied, setCopied] = useState('')
  // The whole address, with the part after # that carries his notes.
  const copy = async () => { try { await navigator.clipboard.writeText(location.href); setCopied('Copied ✓') } catch { setCopied('Copy it from the address bar') } }
  return (
    <Sheet title="Add to your Home Screen" onClose={onClose} foot={<button class="btn btn-secondary press grow" onClick={onAnyway}>Use it here anyway</button>}>
      {safari ? (
        <ol class="steps install">
          <li>Tap the menu button beside the address, then <b>Share</b>. If you already see <ShareIcon />, tap that.</li>
          <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          <li>Open <b>JM Wardrobe</b> from your Home Screen.</li>
        </ol>
      ) : (
        <ol class="steps install">
          <li><button class="link" style={{ fontSize: 17 }} onClick={copy}>{copied || 'Copy the link'}</button></li>
          <li>Open <b>Safari</b> and paste it in the address bar.</li>
          <li>Tap this card there for the next steps.</li>
        </ol>
      )}
      <div class="muted">Your clothes stay safe in the Home Screen app. The browser can clear them after a week, and they don't move over.</div>
    </Sheet>
  )
}
