// "Too worn" notes. The photo tagger scores wear from 0 to 10. Only clear damage counts, and
// at most two notes show in any seven days, worst first: enough to act on, not enough to tire
// anyone out. Other worn pieces are quietly marked and wait their turn in Shop.
import { daysBetween } from './dates'

export const TOO_WORN = 8
export const NOTES_PER_WEEK = 2

export interface Worn { key: string; wear?: number; wearOk?: boolean; noted?: boolean }
export const isTooWorn = (w: { wear?: number; wearOk?: boolean }) => !w.wearOk && (w.wear ?? 0) >= TOO_WORN

/** Notes still allowed today, given the days earlier ones were shown. */
export const notesLeft = (shown: string[] = [], today: string) =>
  Math.max(0, NOTES_PER_WEEK - shown.filter((d) => daysBetween(d, today) < 7).length)

/** Which of the pieces waiting for review get a new note. Ones that have it keep it. */
export function noteFor(pieces: Worn[], shown: string[] | undefined, today: string): Set<string> {
  return new Set(pieces.filter((p) => isTooWorn(p) && !p.noted).sort((a, b) => b.wear! - a.wear!).slice(0, notesLeft(shown, today)).map((p) => p.key))
}

/** "frayed collar" -> "Too worn: frayed collar. Time to replace it." */
export const wornText = (note?: string) => `Too worn${note ? `: ${note.replace(/[.\s]+$/, '')}` : ''}. Time to replace it.`
