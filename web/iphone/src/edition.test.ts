// What makes this edition its owner's own: a blank start, separate storage, a real winter,
// and the Home Screen page on an iPhone.
import { describe, expect, it } from 'vitest'
import { systemPrompt } from './ask'
import { promptFor } from './gemini'
import { whereAmI } from './install'
import { styleBrief } from './magazine'
import { type ColorFamily, type Item, type ItemType, defaultProfile, emptyData, emptyPrefs } from './model'
import { pick } from './picker'
import { SEASONS_12 } from './seasons'
import { parseWeather, viewWeather } from './weather'

const item = (id: string, type: ItemType, colorFamily: ColorFamily, extra: Partial<Item> = {}): Item => ({
  id, name: id, type, colorFamily, contexts: [], fabrics: [], hero: false, paletteFail: false, condition: 'GOOD', status: 'ACTIVE',
  hasPhoto: false, added: '2027-01-01', eligibleDaysUnworn: 0, ...extra,
})
const src = Object.entries(import.meta.glob<string>(['./**/*.ts', './**/*.tsx', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true }))

describe('nobody else in it', () => {
  it('reads the source', () => { expect(src.length).toBeGreaterThan(30) })
  it('names no one and no home town', () => {
    for (const [f, s] of src) expect(s.match(/sacha|la jolla|san diego|silver fox|marine layer/i), f).toBeNull()
  })
  it('never touches the main app\'s storage or its published issue', () => {
    for (const [f, s] of src) {
      expect(s.match(/['"`]wardrobe-coo['":]/), f).toBeNull()
      expect(s.includes('magazine.json'), f).toBe(false)
    }
  })
  it('a blank profile makes no claims in any prompt', () => {
    const d = emptyData()
    const p = defaultProfile()
    const all = [systemPrompt(d, { date: '2027-01-02', occasion: 'WFH' }), promptFor(p), styleBrief(p)]
    for (const t of all) expect(t).not.toMatch(/undefined|autumn|null|: ,|: \.|is \./i)
    expect(all[0]).toContain('no palette set')
    expect(all[1]).toContain('paletteFail: always false')
  })
  it('a chosen season reaches the prompts', () => {
    const s = SEASONS_12.find((x) => x.name === 'True Winter')!
    const p = { ...defaultProfile(), colorSeason: s.name, coreColors: s.core, accentColors: s.accent, avoidColors: s.avoid }
    expect(promptFor(p)).toContain('palette is True Winter')
    expect(styleBrief(p)).toContain('True Winter')
  })
})

describe('winter', () => {
  const time = Array.from({ length: 48 }, (_, h) => `2027-01-0${h < 24 ? 1 : 2}T${String(h % 24).padStart(2, '0')}:00`)
  const w = viewWeather(parseWeather({ hourly: { time, temperature_2m: time.map(() => -12), precipitation_probability: time.map(() => 60) } }, '2027-01-02'))
  const cond = { band: w.band, layer: w.layer, rainy: w.rainy, cold: w.cold, known: true }
  it('says snow, and asks for a warm layer', () => {
    expect(w).toMatchObject({ band: 'COOL', layer: 'WARM', cold: true })
    expect(w.summary).toBe('-12→-12°C · 60% snow')
  })
  it('puts the heaviest layer first', () => {
    const closet = [item('TEE-001', 'TEE', 'GREY', { weight: 'MID' }), item('PANT-001', 'PANT', 'DENIM'), item('SHOE-001', 'SHOE', 'BLACK'),
      item('LAYER-001', 'LAYER', 'NAVY', { weight: 'MID', lastWorn: undefined }), item('LAYER-002', 'LAYER', 'BLACK', { weight: 'HEAVY', lastWorn: '2026-12-30' })]
    expect(pick(closet, [], emptyPrefs(), '2027-01-02', 'WFH', cond).outfits[0].layerId).toBe('LAYER-002')
  })
  it('still dresses him when every top is lightweight', () => {
    const closet = [item('TEE-001', 'TEE', 'BLACK', { weight: 'LIGHT' }), item('PANT-001', 'PANT', 'DENIM'), item('SHOE-001', 'SHOE', 'BLACK')]
    const r = pick(closet, [], emptyPrefs(), '2027-01-02', 'WFH', cond)
    expect(r.outfits).toHaveLength(1)
    expect(r.note).toBe('Closest weight you have for today.')
  })
})

describe('where it opens', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1'
  const chrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1'
  const icon = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
  it('knows Safari, other iPhone browsers, the Home Screen icon and a computer', () => {
    expect(whereAmI(safari, 'iPhone', 5, false)).toEqual({ ios: true, standalone: false, safari: true })
    expect(whereAmI(chrome, 'iPhone', 5, false)).toMatchObject({ ios: true, safari: false })
    expect(whereAmI(icon, 'iPhone', 5, true)).toMatchObject({ ios: true, standalone: true })
    expect(whereAmI('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/27.0 Safari/605.1.15', 'MacIntel', 0, false).ios).toBe(false)
  })
})
