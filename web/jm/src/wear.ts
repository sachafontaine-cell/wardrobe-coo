// "Too worn" notes. The photo tagger scores wear from 0 to 10, and only a piece that is clearly
// worn out and needs replacing counts. They stay rare: one in any seven days for the first nine
// months, then two, worst first. The other worn-out pieces wait their turn without a word.
import type { AppData, Item } from './model'
import { daysBetween } from './dates'

export const TOO_WORN = 9
export const EARLY_MONTHS = 9

export interface Worn { key: string; wear?: number; wearOk?: boolean; noted?: boolean }
export const isTooWorn = (w: { wear?: number; wearOk?: boolean }) => !w.wearOk && (w.wear ?? 0) >= TOO_WORN

/** The nine months start the day his first piece goes in the closet. */
export const startedOn = (items: Item[]): string | undefined => items.map((i) => i.added).sort()[0]

/** Notes allowed in any seven days. */
export function perWeek(started: string | undefined, today: string): number {
  if (!started) return 1
  const [y, m, d] = started.split('-').map(Number)
  const end = new Date(Date.UTC(y, m - 1 + EARLY_MONTHS, d)).toISOString().slice(0, 10)
  return today < end ? 1 : 2
}

/** Notes still allowed today, given the days earlier ones were shown. */
export const notesLeft = (shown: string[] = [], started: string | undefined, today: string) =>
  Math.max(0, perWeek(started, today) - shown.filter((d) => daysBetween(d, today) < 7).length)

export const notesLeftIn = (d: AppData, today: string) => notesLeft(d.prefs.wornAlerts, startedOn(d.items), today)

/** Which of the pieces waiting for review get a new note. Ones that have it keep it. */
export function noteFor(pieces: Worn[], left: number): Set<string> {
  return new Set(pieces.filter((p) => isTooWorn(p) && !p.noted).sort((a, b) => b.wear! - a.wear!).slice(0, left).map((p) => p.key))
}

/** Remembers that notes were shown today. */
export const logNotes = (d: AppData, n: number, today: string): AppData =>
  ({ ...d, prefs: { ...d.prefs, wornAlerts: [...(d.prefs.wornAlerts ?? []), ...Array<string>(n).fill(today)].slice(-20) } })

/** When the week allows it, the worst worn-out piece still waiting gets its note. */
export function nextNote(d: AppData, today: string): AppData {
  if (!notesLeftIn(d, today)) return d
  const next = d.items.filter((i) => i.status === 'ACTIVE' && i.condition !== 'WORN' && isTooWorn({ wear: i.wearWaiting })).sort((a, b) => b.wearWaiting! - a.wearWaiting!)[0]
  if (!next) return d
  return logNotes({ ...d, items: d.items.map((i) => (i.id === next.id ? { ...i, condition: 'WORN', wearWaiting: undefined, notedOn: today } : i)) }, 1, today)
}

/** "frayed collar" -> "Too worn: frayed collar. Time to replace it." */
export const wornText = (note?: string) => `Too worn${note ? `: ${note.replace(/[.\s]+$/, '')}` : ''}. Time to replace it.`
