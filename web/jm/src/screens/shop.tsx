import { useEffect, useState } from 'preact/hooks'
import { type AppData, profileOf } from '../model'
import { type Found, type Need, askedFor, findPicks, foundFor, limitFor, needs, shopsUrl, toCheck } from '../shop'
import { getSettings, useSettings } from '../settings'
import { Crest } from '../ui'

interface Props {
  data: AppData
  today: string
  /** A piece to look for right away, from the closet or a "too worn" note. */
  want?: Need
  onWantDone: () => void
  onSetup: () => void
  onAdd: () => void
  onHide: (key: string) => void
  onReplaced: (itemId: string) => void
}

export function Shop({ data, today, want, onWantDone, onSetup, onAdd, onHide, onReplaced }: Props) {
  const connected = !!useSettings().geminiKey
  const [text, setText] = useState('')
  const [asked, setAsked] = useState<Need | null>(null)
  const [open, setOpen] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState<{ key: string; text: string } | null>(null)
  const [, redraw] = useState(0)
  const p = profileOf(data)

  const find = async (n: Need, more = false) => {
    setOpen(n.key); setErr(null)
    if (!more && foundFor(n.key)) return
    const s = getSettings()
    if (!s.geminiKey || !s.geminiModel) { onSetup(); return }
    if (busy) return
    setBusy(n.key)
    try { await findPicks(s.geminiKey, s.geminiModel, n, data, more) } catch (e) { setErr({ key: n.key, text: (e as Error).message || "Couldn't reach Gemini." }) }
    setBusy(''); redraw((x) => x + 1)
  }
  useEffect(() => { if (want) { setAsked(want); find(want); onWantDone() } }, [want?.key])

  const list = needs(data, today)
  const shown = asked && !list.some((n) => n.key === asked.key) ? [asked, ...list] : list
  const ask = () => { const t = text.trim(); if (!t) return; const n = askedFor(t); setAsked(n); setText(''); find(n) }
  const noSizes = !p.heightFt || !(p.waist || p.pantSize)

  return (
    <div class="main stack">
      <div class="row"><Crest /><h1 class="title grow">Shop</h1></div>

      {!connected ? (
        <div class="card card-pad stack" style={{ gap: 10 }}>
          <div>Connect Gemini and I'll find well-made pieces in your size and budget.</div>
          <button class="btn btn-primary btn-sm press" onClick={onSetup}>Connect Gemini</button>
        </div>
      ) : <>
        <form class="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); ask() }}>
          <input class="field grow" placeholder="What do you need?" value={text} enterKeyHint="search" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
          <button class="btn btn-primary btn-sm press" disabled={!text.trim() || !!busy}>Find</button>
        </form>
        {noSizes && <button class="link" style={{ textAlign: 'left' }} onClick={onSetup}>Add your height and waist so the picks fit</button>}
      </>}

      {shown.length > 0 && <div class="label">Buy next</div>}
      {shown.map((n) => (
        <NeedCard key={n.key} n={n} limit={limitFor(n, p)} check={toCheck(p, n.type).length > 0} onSizes={onSetup} country={p.location.country} found={open === n.key ? foundFor(n.key) : undefined} canFind={connected}
          busy={busy === n.key} blocked={!!busy} error={err?.key === n.key ? err.text : ''} onFind={(more) => find(n, more)}
          onReplaced={n.replaces && data.items.some((i) => i.id === n.replaces && i.status === 'ACTIVE') ? () => { onReplaced(n.replaces!); setAsked(null) } : undefined}
          onSkip={() => { onHide(n.key); if (asked?.key === n.key) setAsked(null) }} />
      ))}
      {!shown.length && (
        <div class="card card-pad stack" style={{ gap: 10 }}>
          <div>{data.items.length ? 'Nothing you need right now.' : "Photograph a few clothes and I'll tell you what to replace first."}</div>
          {!data.items.length && <button class="btn btn-secondary btn-sm press" onClick={onAdd}>Add clothes</button>}
        </div>
      )}
    </div>
  )
}

function NeedCard({ n, limit, check, onSizes, country, found, canFind, busy, blocked, error, onFind, onReplaced, onSkip }: {
  n: Need; limit?: number; check: boolean; onSizes: () => void; country?: string; found?: Found; canFind: boolean; busy: boolean; blocked: boolean; error: string
  onFind: (more: boolean) => void; onReplaced?: () => void; onSkip: () => void
}) {
  return (
    <div class="card card-pad stack" style={{ gap: 12 }}>
      <div class="row" style={{ alignItems: 'flex-start' }}>
        <div class="grow">
          <div style={{ fontWeight: 600, fontSize: 17 }}>{n.title}</div>
          <div class="muted">{[n.why, limit && `up to $${limit}`].filter(Boolean).join(' · ')}</div>
        </div>
        {!found && canFind && !busy && <button class="btn btn-primary btn-sm press" disabled={blocked} onClick={() => onFind(false)}>Find 3</button>}
      </div>
      {busy && <div class="row muted" style={{ gap: 8 }}><div class="spinner" style={{ width: 16, height: 16 }} />Finding three good ones…</div>}
      {error && <div class="muted" style={{ color: 'var(--red-text)' }}>{error}</div>}
      {found?.picks.map((k) => (
        <a key={k.brand + k.product} class="pick press" href={shopsUrl(k, country)} target="_blank" rel="noopener">
          <span class="grow">
            <span class="pick-name">{k.brand} {k.product}</span>
            <span class="muted">{k.why}</span>
            {k.size && <span class="pick-size">Order size {k.size}</span>}
          </span>
          <span class="pick-go">Prices ›</span>
        </a>
      ))}
      {found && check && <button class="link" style={{ textAlign: 'left' }} onClick={onSizes}>Confirm your sizes before you order</button>}
      {found && <div class="muted" style={{ fontSize: 13 }}>I can't see today's prices or stock. Tap a pick to see both on Google Shopping{limit ? `, and skip it over $${limit}` : ''}.</div>}
      <div class="row" style={{ gap: 18 }}>
        {found && !busy && <button class="link" disabled={blocked} onClick={() => onFind(true)}>Show 3 others</button>}
        {onReplaced && <button class="link" onClick={onReplaced}>I replaced it</button>}
        <button class="link" onClick={onSkip}>Not now</button>
      </div>
    </div>
  )
}
