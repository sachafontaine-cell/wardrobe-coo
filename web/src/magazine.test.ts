import { describe, expect, it } from 'vitest'
import { defaultProfile } from './model'
import { choose, dedupe, iconsFor, issueDue, storiesFor, type Verdict } from './magazine'
import type { FoundImage } from './google'

const p = { ...defaultProfile(), styleIcons: ['A', 'B', 'C', 'D', 'E'], lookingFor: '5–7" shorts, up to $100' }
const img = (q: number, page: string, image = ''): FoundImage => ({ q, title: '', page, source: '', image, thumb: '' })

describe('magazine', () => {
  it('rotates three icons per issue', () => {
    expect(iconsFor(p, 0)).toEqual(['A', 'B', 'C'])
    expect(iconsFor(p, 1)).toEqual(['D', 'E', 'A'])
    expect(iconsFor({ ...p, styleIcons: ['A', 'B'] }, 4)).toEqual(['A', 'B'])
  })
  it('builds stories with the budget taken out of the piece', () => {
    const s = storiesFor(p, 0, '2026-07-10')
    expect(s.map((x) => x.section)).toEqual(['A', 'B', 'C', 'Shopping for: 5–7" shorts', 'Shopping for: 5–7" shorts', 'Your palette'])
    expect(s.every((x) => !x.query.includes('$'))).toBe(true)
    expect(s[0].query).toContain('2026')
    expect(storiesFor({ ...p, lookingFor: '' }, 0, '2026-07-10')).toHaveLength(4)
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
