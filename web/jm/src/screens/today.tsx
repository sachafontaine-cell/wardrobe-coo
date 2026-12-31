import { useState } from 'preact/hooks'
import { type AppData, type Item, OCCASIONS, type Occasion, type Slot, labelOf } from '../model'
import { loggedToday, occasionFor, shownOutfit } from '../ops'
import { eveningSwap, reason } from '../picker'
import type { DayContext } from '../context'
import { prettyDate } from '../dates'
import { Crest, Picture, ReviewBanner } from '../ui'

interface Props {
  data: AppData
  today: string
  ctx: DayContext
  /** Setup steps still open, e.g. "Add your city". */
  setup: string[]
  onSetup: () => void
  onHideSetup: () => void
  loadFailed: boolean
  onOk: () => void
  onUndo: () => void
  onSwap: () => void
  onSwapTile: (s: Slot) => void
  onOccasion: (o: Occasion) => void
  onAdd: () => void
  backup?: { lastBackup?: string; onYes: () => void; onLater: () => void }
  tonight?: string
  check?: { text: string; onOpen: () => void; onHide: () => void }
  toReview?: { text: string; onOpen: () => void }
  /** iPhone browser only: opens the Home Screen steps. */
  onHome?: () => void
  worn?: { text: string; onFind: () => void; onFine: () => void }
}

export function Today({ data, today, ctx, setup, onSetup, onHideSetup, loadFailed, onOk, onUndo, onSwap, onSwapTile, onOccasion, onAdd, backup, tonight, check, toReview, onHome, worn }: Props) {
  const items = new Map(data.items.map((i) => [i.id, i]))
  const pick = data.prefs.todayPick?.date === today ? data.prefs.todayPick : undefined
  const outfit = shownOutfit(data, today)
  const logged = !!loggedToday(data, today)
  const cond = ctx.cond
  const occ = occasionFor(data, today, cond)
  const overridden = !!data.prefs.occasionOverride[today]
  const detail = !overridden || occ === ctx.plan.occasion ? ctx.plan.detail : undefined
  const evening = tonight ?? (outfit && ctx.plan.evening ? eveningSwap(outfit, data.items, occ, ctx.plan.evening) : undefined)

  return (
    <div class="main stack">
      <div class="row">
        <Crest />
        <div class="grow">
          <h1 class="title">{prettyDate(today)}</h1>
          <div class="muted">{ctx.weatherLine ?? (ctx.noCity ? 'Planning for 18–22°C' : ctx.weatherFailed ? 'Weather unavailable · planning for 18–22°C' : 'Loading weather…')}</div>
        </div>
      </div>

      {onHome && (
        <button class="card card-pad stack press" style={{ gap: 2, textAlign: 'left' }} onClick={onHome}>
          <span style={{ fontWeight: 600 }}>Welcome, Jean-Marie. Your app is ready</span>
          <span class="muted">Add it to your Home Screen before you add clothes ›</span>
        </button>
      )}

      {setup.length > 0 && (
        <div class="card card-pad row" style={{ gap: 8, padding: '10px 6px 10px 14px' }}>
          <button class="grow" style={{ textAlign: 'left' }} onClick={onSetup}>
            <div style={{ fontWeight: 600 }}>Welcome, Jean-Marie. {setup.length} step{setup.length === 1 ? '' : 's'} to set up</div>
            <div class="muted">{setup.join(' · ')}</div>
          </button>
          <button class="press" style={{ width: 44, height: 44, fontSize: 18 }} aria-label="Hide" onClick={onHideSetup}>✕</button>
        </div>
      )}

      {toReview && <ReviewBanner {...toReview} />}

      {worn && (
        <div class="worn stack" style={{ gap: 10 }}>
          <div style={{ fontWeight: 600 }}>{worn.text}</div>
          <div class="row" style={{ gap: 8 }}>
            <button class="btn btn-primary btn-sm press grow" onClick={worn.onFind}>Find a new one</button>
            <button class="btn btn-secondary btn-sm press" onClick={worn.onFine}>It's fine</button>
          </div>
        </div>
      )}

      {check && (
        <div class="banner">
          <button class="press" onClick={check.onOpen}><span>{check.text}</span><span class="open">Open ›</span></button>
          <button class="x press" aria-label="Hide for 5 days" onClick={check.onHide}>✕</button>
        </div>
      )}

      <OccasionChip current={occ} detail={detail} onPick={onOccasion} />

      {loadFailed ? (
        <div class="card card-pad">I can't read your closet data, so I can't pick an outfit right now.</div>
      ) : !outfit ? (
        <Empty data={data} onAdd={onAdd} />
      ) : (
        <>
          <div class="outfit">
            {([['TOP', outfit.topId], ['BOTTOM', outfit.bottomId], ['SHOES', outfit.shoeId], ...(outfit.layerId ? [['LAYER', outfit.layerId]] : [])] as [Slot, string][]).map(([slot, id]) => {
              const it = items.get(id)
              return (
                <button key={slot} class="tile press" disabled={logged} onClick={() => onSwapTile(slot)} aria-label={`Swap ${it?.name ?? ''}`}>
                  <Picture id={id} hasPhoto={it?.hasPhoto} type={it?.type} color={it?.colorFamily} />
                  <span class="tile-name">{it?.name}</span>
                </button>
              )
            })}
          </div>
          <div style={{ fontSize: 16 }}>{reason(outfit, items, cond, pick?.note ?? '')}</div>
          {evening && <div class="muted" style={{ fontSize: 15 }}>{evening}</div>}
          {logged ? (
            <div class="row" style={{ gap: 10 }}>
              <div class="btn logged grow">✓&nbsp; Logged</div>
              <button class="btn-ghost press" onClick={onUndo}>Undo</button>
            </div>
          ) : (
            <div class="row" style={{ gap: 10 }}>
              <button class="btn btn-primary grow press" onClick={onOk}>OK</button>
              <button class="btn btn-secondary press" style={{ width: 112 }} onClick={onSwap}>Swap</button>
            </div>
          )}
          {logged && backup && (
            <div class="card card-pad stack" style={{ gap: 10 }}>
              <div>Back up your closet?</div>
              <div class="muted">{backup.lastBackup ? 'It has been 4 weeks.' : "You haven't backed up yet."} Save it to your Files.</div>
              <div class="row" style={{ gap: 10 }}>
                <button class="btn btn-primary btn-sm press grow" onClick={backup.onYes}>Yes, back up</button>
                <button class="btn-ghost press" style={{ height: 48 }} onClick={backup.onLater}>Later</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function OccasionChip({ current, detail, onPick }: { current: Occasion; detail?: string; onPick: (o: Occasion) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative', alignSelf: 'flex-start' }}>
      <button class="pill press" onClick={() => setOpen(!open)}>{labelOf(OCCASIONS, current)}{detail ? ` · ${detail}` : ''} <span aria-hidden="true">▾</span></button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 25 }} onClick={() => setOpen(false)} />
          <div class="menu" style={{ top: 50, left: 0 }}>
            {OCCASIONS.map((o) => <button key={o.code} onClick={() => { setOpen(false); onPick(o.code) }}>{o.label}</button>)}
          </div>
        </>
      )}
    </div>
  )
}

function Empty({ data, onAdd }: { data: AppData; onAdd: () => void }) {
  const active = data.items.filter((i: Item) => i.status === 'ACTIVE')
  const has = (s: string[]) => active.some((i) => s.includes(i.type))
  const missing = [!has(['POLO', 'TEE', 'SHIRT']) && 'a top', !has(['PANT', 'SHORT']) && 'a bottom', !has(['SHOE']) && 'shoes'].filter(Boolean) as string[]
  const text = missing.length
    ? `Add ${missing.length > 1 ? missing.slice(0, -1).join(', ') + ' and ' + missing[missing.length - 1] : missing[0]} to get your first outfit.`
    : "Nothing fits today's rules. Add a few more pieces, or change today's occasion."
  return (
    <div class="card card-pad stack">
      <div>{text}</div>
      <button class="btn btn-primary press" onClick={onAdd}>Add clothes</button>
    </div>
  )
}
