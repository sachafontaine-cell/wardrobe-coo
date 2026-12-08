import { describe, expect, it } from 'vitest'
import { defaultProfile } from './model'
import { choose, dedupe, iconsFor, issueDue, pieceOf, storiesFor, type Verdict } from './magazine'
import type { Photo } from './photos'

const p = { ...defaultProfile(), styleIcons: ['A', 'B', 'C', 'D', 'E'], lookingFor: '5–7" shorts, up to $100' }
const img = (q: number, page: string, image = ''): Photo => ({ q, title: '', page, credit: '', image, thumb: '', portrait: true })

describe('magazine', () => {
  it('rotates three icons per issue', () => {
    expect(iconsFor(p, 0)).toEqual(['A', 'B', 'C'])
    expect(iconsFor(p, 1)).toEqual(['D', 'E', 'A'])
    expect(iconsFor({ ...p, styleIcons: ['A', 'B'] }, 4)).toEqual(['A', 'B'])
  })
  it('builds stories from icons, the piece and street style', () => {
    const s = storiesFor(p, 0)
    expect(s.map((x) => x.section)).toEqual(['A', 'B', 'C', 'Shopping for: shorts', 'Street style'])
    expect(s[0].commons).toBe('intitle:"A"')
    expect(s.every((x) => !`${x.commons} ${x.openverse ?? ''}`.includes('$'))).toBe(true)
    expect(storiesFor({ ...p, lookingFor: '' }, 0)).toHaveLength(4)
    expect(pieceOf('Linen shirts under $80')).toBe('linen shirts')
  })
  it('drops repeat pages and images, and caps each story', () => {
    const out = dedupe([
      img(0, 'https://www.x.com/a?utm=1', 'https://i.com/1.jpg'),
      img(0, 'http://x.com/a/'),
      img(1, 'https://y.com/b', 'https://i.com/1.jpg'),
      img(1, 'https://y.com/c'),
      img(1, 'https://y.com/d'),
    ], 1)
    expect(out.map((f) => f.page)).toEqual(['https://www.x.com/a?utm=1', 'https://y.com/c'])
  })
  it('keeps pages with no image', () => {
    expect(dedupe([img(0, 'https://a.com/1'), img(0, 'https://a.com/2')])).toHaveLength(2)
  })
  it('chooses the best looks, a few per story', () => {
    const v = (i: number, score: number, keep = true): Verdict => ({ i, keep, score, caption: 'c', pieces: [] })
    const out = choose([v(0, 7), v(1, 9), v(2, 8), v(3, 10, false), v(4, 5), v(5, 6)], (i) => (i < 3 ? 0 : 1), 12, 2)
    expect(out.map((x) => x.i)).toEqual([1, 2, 5])
  })
  it('is due every three days', () => {
    expect(issueDue(undefined)).toBe(true)
    expect(issueDue({ n: 1, built: '2026-07-01', looks: [] }, '2026-07-03')).toBe(false)
    expect(issueDue({ n: 1, built: '2026-07-01', looks: [] }, '2026-07-04')).toBe(true)
  })
})

describe('magazine search summary', () => {
  it('says how many looks came from magazines and what was blocked', async () => {
    const { webSummary } = await import('./magazine')
    const w = { feeds: { GQ: 4, Esquire: 3 }, pages: 7, opened: 2, blocked: { 'GQ 403': 4 }, photos: 12, loaded: 9 }
    expect(webSummary({ n: 1, built: '2026-12-07', looks: [], web: w, fromWeb: 0 })).toBe("No magazine looks this time. Feeds: GQ 4, Esquire 3. 7 stories, 2 opened, 12 photos, 9 loaded. Didn't open: GQ 403 ×4.")
    expect(webSummary({ n: 1, built: '2026-12-07', looks: [] })).toBe('')
  })
})

describe('choose with a minimum score', () => {
  it('takes near misses when a number is given', async () => {
    const { choose } = await import('./magazine')
    const v = [{ i: 0, keep: false, score: 2, caption: 'a', pieces: [] }, { i: 1, keep: true, score: 8, caption: 'b', pieces: [] }, { i: 2, keep: false, score: 0, caption: 'c', pieces: [] }]
    expect(choose(v, () => 0, 12, 12, true).map((x) => x.i)).toEqual([1])
    expect(choose(v, () => 0, 12, 12, 1).map((x) => x.i)).toEqual([1, 0])
  })
})

describe('nightly issue', () => {
  it('replaces the phone issue only when newer and not taken yet', async () => {
    const { shouldAdopt } = await import('./magazine')
    const look = { id: 'a' } as never
    const remote = { n: 4, built: '2026-12-09', at: '2026-12-09T10:05:00Z', looks: [look] }
    expect(shouldAdopt(undefined, remote)).toBe(true)
    expect(shouldAdopt({ n: 7, built: '2026-12-08', at: '2026-12-08T21:00:00Z', looks: [] }, remote)).toBe(true)
    expect(shouldAdopt({ n: 7, built: '2026-12-09', at: '2026-12-09T15:00:00Z', looks: [] }, remote)).toBe(false)
    expect(shouldAdopt(undefined, remote, '2026-12-09T10:05:00Z')).toBe(false)
    expect(shouldAdopt(undefined, { ...remote, looks: [] })).toBe(false)
    expect(shouldAdopt({ n: 7, built: '2026-12-08', at: '2026-12-08T21:00:00Z', looks: [look, look, look] }, remote)).toBe(false)
  })
})

describe('editor checks', () => {
  it('keeps only trim looks with no outerwear', async () => {
    const { verdictOf } = await import('./magazine')
    expect(verdictOf({ i: 0, outfit: true, full: true, baggy: false, outerwear: false, score: 8 }).keep).toBe(true)
    expect(verdictOf({ i: 0, full: true, baggy: true, score: 8 }).keep).toBe(false)
    expect(verdictOf({ i: 0, full: true, outerwear: true, score: 9 }).keep).toBe(false)
    expect(verdictOf({ i: 0, full: false, score: 9 }).keep).toBe(true)
    expect(verdictOf({ i: 0, full: true, score: 8 }).score).toBeGreaterThan(verdictOf({ i: 0, full: false, score: 8 }).score)
    expect(verdictOf({ i: 0, event: true, score: 9 }).keep).toBe(false)
  })
})

