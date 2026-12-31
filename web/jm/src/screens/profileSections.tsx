// Profile sections: each is a row with a one-line summary that opens an editor sheet.
import { SEASONS_12, seasonByName } from '../seasons'
import { useState } from 'preact/hooks'
import { type Profile, TYPES } from '../model'
import { budgetLabel } from '../shop'
import { applyStarter, parseStarter } from '../starter'
import { geocode } from '../weather'
import { Chip, Chips, Sheet } from '../ui'

type Field =
  | { kind: 'num'; key: keyof Profile; label: string; unit: string; step?: number }
  | { kind: 'text'; key: keyof Profile; label: string }
  | { kind: 'one'; key: keyof Profile; label: string; options: string[] }
  | { kind: 'list'; key: keyof Profile; label: string }
  | { kind: 'toggle'; key: keyof Profile; label: string }

interface Section { title: string; summary: (p: Profile) => string; fields?: Field[]; custom?: 'mix' | 'location' | 'season' | 'budget' }

const join = (xs: (string | number | undefined | false)[], sep = ' · ') => xs.filter((x) => x !== undefined && x !== '' && x !== false).join(sep)
const height = (p: Profile) => (p.heightFt ? `${p.heightFt}′${p.heightIn ?? 0}″` : undefined)

export const SECTIONS: Section[] = [
  { title: 'City', summary: (p) => p.location.name || 'Add yours', custom: 'location' },
  {
    title: 'Body', summary: (p) => join([height(p), p.weightLb && `${p.weightLb} lb`, p.build]) || 'Add yours',
    fields: [
      { kind: 'num', key: 'heightFt', label: 'Height (ft)', unit: 'ft' }, { kind: 'num', key: 'heightIn', label: 'Height (in)', unit: 'in' },
      { kind: 'num', key: 'weightLb', label: 'Weight', unit: 'lb' },
      { kind: 'one', key: 'build', label: 'Build', options: ['Slim', 'Average', 'Athletic', 'Broad'] },
      { kind: 'one', key: 'torso', label: 'Torso vs legs', options: ['Short torso', 'Balanced', 'Long torso'] },
    ],
  },
  {
    title: 'Sizes', summary: (p) => join([p.waist && `${p.waist}″ waist`, p.inseam && `${p.inseam}″ inseam`, p.poloSize && `polo ${p.poloSize}`, p.shoeSize && `shoe ${p.shoeSize}`]) || 'Not set',
    fields: [
      { kind: 'num', key: 'chest', label: 'Chest', unit: 'in', step: 0.5 }, { kind: 'num', key: 'waist', label: 'Waist', unit: 'in', step: 0.5 },
      { kind: 'num', key: 'inseam', label: 'Inseam', unit: 'in', step: 0.5 }, { kind: 'num', key: 'neck', label: 'Neck', unit: 'in', step: 0.5 },
      { kind: 'num', key: 'sleeve', label: 'Sleeve', unit: 'in', step: 0.5 },
      { kind: 'text', key: 'shirtSize', label: 'Shirt size' }, { kind: 'text', key: 'poloSize', label: 'Polo size' }, { kind: 'text', key: 'teeSize', label: 'Tee size' },
      { kind: 'text', key: 'pantSize', label: 'Pant size' }, { kind: 'text', key: 'shortSize', label: 'Short size' }, { kind: 'text', key: 'shoeSize', label: 'Shoe size' },
    ],
  },
  { title: 'Budget', summary: (p) => `Pants up to $${p.budget.PANT}`, custom: 'budget' },
  {
    title: 'Fit', summary: (p) => join([p.fitOverall, `${p.pantBreak.toLowerCase()} break`, `${p.rise.toLowerCase()} rise`]),
    fields: [
      { kind: 'one', key: 'fitOverall', label: 'Overall fit', options: ['Trim', 'Tailored', 'Regular', 'Relaxed'] },
      { kind: 'one', key: 'pantBreak', label: 'Pant break', options: ['None', 'Slight', 'Full'] },
      { kind: 'one', key: 'rise', label: 'Rise', options: ['Low', 'Mid', 'Mid-high', 'High'] },
      { kind: 'list', key: 'fitNotes', label: 'Fit notes' },
    ],
  },
  {
    title: 'Colors', summary: (p) => p.colorSeason || (p.coreColors.length ? `${p.coreColors.length} colors` : 'Not set'), custom: 'season',
    fields: [
      { kind: 'list', key: 'coreColors', label: 'Core colors' },
      { kind: 'list', key: 'accentColors', label: 'Accent colors (max one per outfit)' }, { kind: 'list', key: 'avoidColors', label: 'Avoid near the face' },
      { kind: 'toggle', key: 'blackRule', label: 'No black near the face' },
    ],
  },
  {
    title: 'Style', summary: (p) => p.styleWords[0] ?? 'Not set',
    fields: [{ kind: 'list', key: 'styleWords', label: 'Style words' }, { kind: 'list', key: 'hardNos', label: 'Hard nos' }],
  },
  {
    title: 'Care', summary: (p) => join([p.neverIron && 'No ironing', p.noDryCleanCasual && 'no dry-clean casual'], ', ') || 'No rules',
    fields: [{ kind: 'toggle', key: 'neverIron', label: 'Never iron' }, { kind: 'toggle', key: 'noDryCleanCasual', label: 'No dry-clean-only casual' }],
  },
  {
    title: 'Fabrics', summary: (p) => (p.fabricUse.length + p.fabricReject.length ? `${p.fabricUse.length} liked · ${p.fabricReject.length} avoided` : 'Not set'),
    fields: [{ kind: 'list', key: 'fabricUse', label: 'Liked' }, { kind: 'list', key: 'fabricReject', label: 'Avoided' }],
  },
  {
    title: 'Brands', summary: (p) => { const n = p.brands1.length + p.brands2.length + p.brands3.length; return n ? `${n} brand${n === 1 ? '' : 's'}` : 'Not set' },
    fields: [
      { kind: 'list', key: 'brands1', label: 'Tier 1 · buy freely' }, { kind: 'list', key: 'brands2', label: 'Tier 2 · check the fabric' },
      { kind: 'list', key: 'brands3', label: 'Tier 3 · specific items' },
    ],
  },
  { title: 'Life mix', summary: (p) => `Work ${p.lifeMix.WFH}% · Weekend ${p.lifeMix.FAMILY}%`, custom: 'mix' },
]

export function SectionSheet({ section, profile, onSave, onClose }: { section: Section; profile: Profile; onSave: (p: Profile) => void; onClose: () => void }) {
  const [p, setP] = useState<Profile>(profile)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof Profile, v: unknown) => setP({ ...p, [k]: v })

  const isOpen = (k: string) => (p.unconfirmed ?? []).includes(k)
  // Saving a section means he has looked at it, so nothing in it is waiting to be confirmed.
  const done = (x: Profile) => onSave({ ...x, unconfirmed: (x.unconfirmed ?? []).filter((k) => !section.fields?.some((f) => f.key === k)) })

  const save = async () => {
    if (section.custom === 'mix') {
      const total = Object.values(p.lifeMix).reduce((a, b) => a + b, 0)
      if (total !== 100) { setErr(`These add up to ${total}%. Make them total 100%.`); return }
    }
    if (section.custom === 'location' && !p.location.name.trim()) { setErr('Type your city, e.g. “Boston, MA”.'); return }
    if (section.custom === 'location' && p.location.name !== profile.location.name) {
      setBusy(true); setErr('Finding it…')
      const hit = await geocode(p.location.name).catch(() => undefined)
      setBusy(false)
      if (!hit) { setErr("Couldn't find that place. Try “City, Province”."); return }
      done({ ...p, location: hit }); return
    }
    done(p)
  }

  return (
    <Sheet title={section.title} onClose={onClose} foot={<button class="btn btn-primary press grow" disabled={busy} onClick={save}>Save</button>}>
      {section.custom === 'season' && (() => {
        const s = seasonByName(p.colorSeason)
        return (
          <div class="stack" style={{ gap: 6 }}>
            <span class="label">Color season</span>
            <select class="field" value={s ? s.name : ''} onChange={(e) => {
              const n = seasonByName((e.target as HTMLSelectElement).value)
              setP(n ? { ...p, colorSeason: n.name, coreColors: n.core, accentColors: n.accent, avoidColors: n.avoid, blackRule: !n.blackOk }
                : { ...p, colorSeason: '', coreColors: [], accentColors: [], avoidColors: [], blackRule: false })
            }}>
              <option value="">No season: any color is fine</option>
              {['Spring', 'Summer', 'Autumn', 'Winter'].map((g) => (
                <optgroup key={g} label={g}>{SEASONS_12.filter((x) => x.name.endsWith(g)).map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</optgroup>
              ))}
            </select>
            <div class="muted">{s ? `${s.look} Picking a season fills the colors below; tweak any of them.` : 'Not sure? Warm undertone (veins look green, gold flatters) → Spring or Autumn. Cool (veins blue, silver flatters) → Summer or Winter.'}</div>
          </div>
        )
      })()}
      {section.fields?.some((f) => isOpen(f.key)) && <div class="muted">Check the ones marked “to confirm”, then save.</div>}
      {section.fields?.map((f) => <FieldEditor key={String(f.key)} f={isOpen(f.key) ? { ...f, label: `${f.label} · to confirm` } : f} value={p[f.key]} onChange={(v) => set(f.key, v)} />)}
      {section.custom === 'mix' && (
        <div class="stack" style={{ gap: 10 }}>
          <div class="muted">How your weeks split. Used to balance the closet.</div>
          {(['WFH', 'FAMILY', 'ACTIVE', 'EXEC', 'DATE'] as const).map((k) => (
            <label key={k} class="row" style={{ gap: 10 }}>
              <span class="grow">{{ WFH: 'Work', FAMILY: 'Weekend', ACTIVE: 'Active', EXEC: 'Meetings', DATE: 'Date & trips' }[k]}</span>
              <input class="field" style={{ width: 90 }} type="number" inputMode="numeric" value={p.lifeMix[k]}
                onInput={(e) => setP({ ...p, lifeMix: { ...p.lifeMix, [k]: Number((e.target as HTMLInputElement).value) || 0 } })} />
              <span>%</span>
            </label>
          ))}
          <div class="muted">Total: {Object.values(p.lifeMix).reduce((a, b) => a + b, 0)}%</div>
        </div>
      )}
      {section.custom === 'budget' && (
        <div class="stack" style={{ gap: 10 }}>
          <div class="muted">The most to spend on one piece. Shop stays under it.</div>
          {TYPES.map((t) => (
            <label key={t.code} class="row" style={{ gap: 10 }}>
              <span class="grow">{budgetLabel(t.code)}</span>
              <span>$</span>
              <input class="field" style={{ width: 100 }} type="number" inputMode="numeric" value={p.budget[t.code]}
                onInput={(e) => setP({ ...p, budget: { ...p.budget, [t.code]: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) } })} />
            </label>
          ))}
        </div>
      )}
      {section.custom === 'location' && (
        <div class="stack" style={{ gap: 8 }}>
          <div class="label">City</div>
          <input class="field" value={p.location.name} placeholder="City, Province or State" autoComplete="address-level2" onInput={(e) => setP({ ...p, location: { ...p.location, name: (e.target as HTMLInputElement).value } })} />
          <div class="muted">For the weather, and for shops and prices near you.</div>
        </div>
      )}
      {err && <div class="muted">{err}</div>}
    </Sheet>
  )
}

function FieldEditor({ f, value, onChange }: { f: Field; value: unknown; onChange: (v: unknown) => void }) {
  if (f.kind === 'num') return (
    <label class="stack" style={{ gap: 6 }}>
      <span class="label">{f.label}</span>
      <div class="row" style={{ gap: 8 }}>
        <input class="field grow" type="number" inputMode="decimal" step={f.step ?? 1} value={(value as number | undefined) ?? ''}
          onInput={(e) => { const v = (e.target as HTMLInputElement).value; onChange(v === '' ? undefined : Number(v)) }} />
        <span class="muted">{f.unit}</span>
      </div>
    </label>
  )
  if (f.kind === 'text') return (
    <label class="stack" style={{ gap: 6 }}>
      <span class="label">{f.label}</span>
      <input class="field" value={(value as string | undefined) ?? ''} onInput={(e) => onChange((e.target as HTMLInputElement).value || undefined)} />
    </label>
  )
  if (f.kind === 'one') return (
    <div class="stack" style={{ gap: 6 }}>
      <span class="label">{f.label}</span>
      <Chips options={f.options.map((o) => ({ code: o, label: o }))} selected={value ? [String(value)] : []} onToggle={(c) => onChange(value === c ? undefined : c)} />
    </div>
  )
  if (f.kind === 'toggle') return (
    <div class="row">
      <span class="grow">{f.label}</span>
      <Chip label={value ? 'On' : 'Off'} on={!!value} onClick={() => onChange(!value)} />
    </div>
  )
  return <ListEditor label={f.label} value={(value as string[]) ?? []} onChange={onChange} />
}

function ListEditor({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const add = () => { const t = draft.trim(); if (t && !value.includes(t)) onChange([...value, t]); setDraft('') }
  return (
    <div class="stack" style={{ gap: 8 }}>
      <span class="label">{label}</span>
      <div class="chips">{value.map((v) => <Chip key={v} label={`${v}  ×`} on onClick={() => onChange(value.filter((x) => x !== v))} />)}</div>
      <div class="row" style={{ gap: 8 }}>
        <input class="field grow" placeholder="Add…" value={draft} onInput={(e) => setDraft((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} />
        <button class="btn btn-secondary btn-sm press" onClick={add}>Add</button>
      </div>
    </div>
  )
}

/** Paste starter notes: read on this phone only, and never over something he set himself. */
export function StarterSheet({ profile, onSave, onClose }: { profile: Profile; onSave: (p: Profile) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const load = async () => {
    const s = parseStarter(text)
    if (!s.count) { setMsg("I can't read that. Copy the whole message and paste it again."); return }
    let next = applyStarter(profile, s)
    if (s.city && !s.place && !profile.location.name) {
      setBusy(true); setMsg('Finding your city…')
      const hit = await geocode(s.city).catch(() => undefined)
      setBusy(false)
      if (hit) next = { ...next, location: hit }
    }
    onSave(next)
  }
  return (
    <Sheet title="Starter notes" onClose={onClose} foot={<button class="btn btn-primary press grow" disabled={busy || !text.trim()} onClick={load}>Add to my profile</button>}>
      <div class="muted">Paste your setup link, or a message with your sizes and fit notes. You can change any of it after.</div>
      <textarea class="field" rows={10} placeholder="Paste here" value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      {msg && <div class="muted">{msg}</div>}
    </Sheet>
  )
}
