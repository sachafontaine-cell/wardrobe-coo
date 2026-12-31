// Starter notes: a short message someone who knows his fit can write for him. He pastes it in
// Profile on his own phone; it is read there and sent nowhere. Lines look like "Waist: 32 (to confirm)".
import { type Profile, defaultProfile } from './model'

export interface Starter { patch: Partial<Profile>; city?: string; unconfirmed: string[]; count: number }

const SIZE_KEYS: [RegExp, (keyof Profile)[], number, number][] = [
  [/^waist$/, ['waist'], 24, 60], [/^inseam$/, ['inseam'], 24, 40], [/^chest$/, ['chest'], 30, 64], [/^neck$/, ['neck'], 12, 24], [/^sleeves?$/, ['sleeve'], 26, 42],
]
const TEXT_KEYS: [RegExp, (keyof Profile)[]][] = [
  [/^tops?$/, ['shirtSize', 'poloSize', 'teeSize']], [/^shirts?$/, ['shirtSize']], [/^polos?$/, ['poloSize']], [/^tees?$/, ['teeSize']],
  [/^(pants?|jeans)$/, ['pantSize']], [/^shorts?$/, ['shortSize']], [/^shoes?$/, ['shoeSize']],
]
const RISES = ['Low', 'Mid', 'Mid-high', 'High']
const FITS = ['Trim', 'Tailored', 'Regular', 'Relaxed']

export function parseStarter(text: string): Starter {
  const patch: Record<string, unknown> = {}
  const unconfirmed = new Set<string>()
  const notes: string[] = []
  let city: string | undefined
  let count = 0
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.replace(/[*_•]/g, '').trim().replace(/^-\s*/, '').match(/^([A-Za-z ]{2,20}):\s*(.+)$/)
    if (!m) continue
    const key = m[1].trim().toLowerCase()
    const check = /\(to confirm\)/i.test(m[2])
    const v = m[2].replace(/\(to confirm\)/i, '').replace(/[’‘′]/g, "'").replace(/[”“″]/g, '"').trim()
    if (!v) continue
    const put = (keys: (keyof Profile)[], value: unknown) => {
      for (const k of keys) { patch[k] = value; if (check) unconfirmed.add(k); else unconfirmed.delete(k) }
      count++
    }
    if (key === 'height') {
      const h = v.match(/^(\d)\s*(?:'|ft)\s*(\d{1,2}(?:\.5)?)?/)
      if (h && Number(h[2] ?? 0) < 12) { put(['heightFt'], Number(h[1])); patch.heightIn = Number(h[2] ?? 0) }
      continue
    }
    const size = SIZE_KEYS.find(([re]) => re.test(key))
    if (size) { const n = parseFloat(v); if (n >= size[2] && n <= size[3]) put(size[1], n); continue }
    const word = TEXT_KEYS.find(([re]) => re.test(key))
    if (word) { put(word[1], v.slice(0, 20)); continue }
    if (key === 'city') { city = v.slice(0, 60); count++ }
    else if (key === 'rise') { const r = RISES.find((x) => x.toLowerCase() === v.toLowerCase()); if (r) put(['rise'], r) }
    else if (key === 'fit') { const f = FITS.find((x) => x.toLowerCase() === v.toLowerCase()); if (f) put(['fitOverall'], f) }
    else if (/^(show off|tops? fit|pants? fit|fit note|length)$/.test(key) && notes.length < 8) { notes.push(`${m[1].trim()}: ${v}`.slice(0, 220)); count++ }
  }
  if (notes.length) patch.fitNotes = notes
  return { patch: patch as Partial<Profile>, city, unconfirmed: [...unconfirmed], count }
}

/** Fills in only what he hasn't set himself: his own entries always win. */
export function applyStarter(p: Profile, s: Starter): Profile {
  const blank = defaultProfile() as unknown as Record<string, unknown>
  const cur = p as unknown as Record<string, unknown>
  const next: Record<string, unknown> = { ...cur }
  const open = new Set(p.unconfirmed ?? [])
  for (const [k, v] of Object.entries(s.patch)) {
    const own = k === 'heightIn' ? 'heightFt' : k
    const free = cur[own] === undefined || cur[own] === blank[own] || (Array.isArray(cur[own]) && !(cur[own] as unknown[]).length) || (p.unconfirmed ?? []).includes(own)
    if (!free) continue
    next[k] = v
    if (s.unconfirmed.includes(k)) open.add(k); else if (k !== 'heightIn') open.delete(k)
  }
  next.unconfirmed = [...open]
  return next as unknown as Profile
}
