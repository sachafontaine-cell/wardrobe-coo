// Starter notes: a short text someone who knows his fit can write for him, with lines like
// "Waist: 32 (to confirm)" or "Waist: 32?". It arrives in his own setup link, after the #, a part
// that browsers never send to the website. It is read on his phone and is not in this code.
// It can also be pasted in Profile, as the text or as the whole link.
import { type Profile, defaultProfile, profileOf } from './model'
import { getSettings, setSettings } from './settings'
import { getData, update } from './store'

export interface Starter { patch: Partial<Profile>; city?: string; place?: Profile['location']; unconfirmed: string[]; count: number }

const SIZE_KEYS: [RegExp, (keyof Profile)[], number, number][] = [
  [/^waist$/, ['waist'], 24, 60], [/^inseam$/, ['inseam'], 24, 40], [/^chest$/, ['chest'], 30, 64], [/^neck$/, ['neck'], 12, 24], [/^sleeves?$/, ['sleeve'], 26, 42],
]
const TEXT_KEYS: [RegExp, (keyof Profile)[]][] = [
  [/^tops?$/, ['shirtSize', 'poloSize', 'teeSize']], [/^shirts?$/, ['shirtSize']], [/^polos?$/, ['poloSize']], [/^tees?$/, ['teeSize']],
  [/^(pants?|jeans)$/, ['pantSize']], [/^shorts?$/, ['shortSize']], [/^shoes?$/, ['shoeSize']],
]
const RISES = ['Low', 'Mid', 'Mid-high', 'High']
const FITS = ['Trim', 'Tailored', 'Regular', 'Relaxed']

const enc = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** The part of a setup link that carries the notes. */
export const linkFor = (text: string) => `#s=${enc(text)}`
/** The notes inside a setup link, if there are any. */
export function notesIn(link: string): string | undefined {
  const m = link.match(/#s=([A-Za-z0-9_-]+)/)
  if (!m) return undefined
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))) } catch { return undefined }
}

export function parseStarter(input: string): Starter {
  const text = notesIn(input) ?? input
  const patch: Record<string, unknown> = {}
  const unconfirmed = new Set<string>()
  const notes: string[] = []
  let city: string | undefined
  let place: Profile['location'] | undefined
  let count = 0
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.replace(/[*_•]/g, '').trim().replace(/^-\s*/, '').match(/^([A-Za-z ]{2,20}):\s*(.+)$/)
    if (!m) continue
    const key = m[1].trim().toLowerCase()
    const check = /\(to confirm\)|\?$/i.test(m[2].trim())
    const v = m[2].trim().replace(/\(to confirm\)|\?$/i, '').replace(/[’‘′]/g, "'").replace(/[”“″]/g, '"').trim()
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
    if (key === 'city') {
      // "Springfield, Illinois @39.8,-89.6,US" needs no look-up.
      const at = v.match(/^(.{2,60}?)\s*@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),([A-Z]{2})$/)
      if (at) { place = { name: at[1], lat: Number(at[2]), lon: Number(at[3]), country: at[4] }; city = at[1] } else city = v.slice(0, 60)
      count++
    }
    else if (key === 'rise') { const r = RISES.find((x) => x.toLowerCase() === v.toLowerCase()); if (r) put(['rise'], r) }
    else if (key === 'fit') { const f = FITS.find((x) => x.toLowerCase() === v.toLowerCase()); if (f) put(['fitOverall'], f) }
    else if (/^(show off|tops? fit|pants? fit|fit note|length)$/.test(key) && notes.length < 8) { notes.push(`${m[1].trim()}: ${v}`.slice(0, 220)); count++ }
  }
  if (notes.length) patch.fitNotes = notes
  return { patch: patch as Partial<Profile>, city, place, unconfirmed: [...unconfirmed], count }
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
  if (s.place && !p.location.name) next.location = s.place
  return next as unknown as Profile
}

/** Puts a link's notes in the profile, once per link, so what he changes or removes stays that way. */
function take(text: string): boolean {
  const s = parseStarter(text)
  if (!s.count || getSettings().starter === text) return false
  update((d) => ({ ...d, profile: applyStarter(profileOf(d), s) }))
  setSettings({ starter: text })
  return true
}

const SHELF = 'wardrobe-coo-jm-starter'
const SLOT = '/wardrobe-coo/jm/starter-notes'
/** The address first. On iPhone it is also what the Home Screen icon opens. */
export function takeLink(hash: string): boolean {
  const text = notesIn(hash)
  if (!text) return false
  // A second way across, in case the icon ever opens without it. This stays on the phone too.
  try { void caches.open(SHELF).then((c) => c.put(SLOT, new Response(text))).catch(() => {}) } catch { /* not available */ }
  return take(text)
}
export async function takeShelf(): Promise<boolean> {
  try {
    if (getSettings().starter) return false
    const r = await (await caches.open(SHELF)).match(SLOT)
    return r ? take(await r.text()) : false
  } catch { return false }
}
