// What makes this edition Jean-Marie's own: a blank start, separate storage, honest shopping,
// rare "too worn" notes, a real winter, and the Home Screen page on an iPhone.
import { describe, expect, it } from 'vitest'
import { systemPrompt } from './ask'
import { promptFor } from './gemini'
import { whereAmI } from './install'
import { type ColorFamily, type Item, type ItemType, defaultProfile, emptyData, emptyPrefs } from './model'
import { pick } from './picker'
import { SEASONS_12 } from './seasons'
import { askedFor, cleanPicks, needs, shopPrompt, shopsUrl, toCheck, typeOf } from './shop'
import { applyStarter, linkFor, notesIn, parseStarter } from './starter'
import { nextNote, noteFor, notesLeft, perWeek, wornText } from './wear'
import { parseWeather, viewWeather } from './weather'

const item = (id: string, type: ItemType, colorFamily: ColorFamily, extra: Partial<Item> = {}): Item => ({
  id, name: id, type, colorFamily, contexts: [], fabrics: [], hero: false, paletteFail: false, condition: 'GOOD', status: 'ACTIVE',
  hasPhoto: false, added: '2027-01-01', eligibleDaysUnworn: 0, ...extra,
})
const src = Object.entries(import.meta.glob<string>(['./**/*.ts', './**/*.tsx', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true }))

describe('nobody else in it', () => {
  it('reads the source', () => { expect(src.length).toBeGreaterThan(30) })
  it('gives a first name and nothing else about anyone', () => {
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
    const all = [systemPrompt(d, { date: '2027-01-02', occasion: 'WFH' }), promptFor(p), shopPrompt(askedFor('dark jeans'), d)]
    for (const t of all) expect(t).not.toMatch(/undefined|autumn|null|: ,|: \.|is \./i)
    expect(all[0]).toContain('no palette set')
    expect(all[1]).toContain('paletteFail: always false')
  })
  it('a chosen season reaches the prompts', () => {
    const s = SEASONS_12.find((x) => x.name === 'True Winter')!
    const p = { ...defaultProfile(), colorSeason: s.name, coreColors: s.core, accentColors: s.accent, avoidColors: s.avoid }
    expect(promptFor(p)).toContain('palette is True Winter')
  })
})

describe('shop', () => {
  const closet = (extra: Item[] = []) => ({ ...emptyData(), items: [...Array.from({ length: 8 }, (_, k) => item(`TEE-00${k + 1}`, 'TEE', 'GREY')), ...extra] })
  it('stays quiet about gaps until the closet is in, then lists three things at most, worn-out pieces first', () => {
    expect(needs({ ...emptyData(), items: [item('TEE-001', 'TEE', 'GREY')] }, '2027-01-02')).toEqual([])
    const n = needs(closet([item('PANT-001', 'PANT', 'DENIM', { name: 'Dark jeans', condition: 'WORN', wornNote: 'worn-through knee' })]), '2027-01-02')
    expect(n).toHaveLength(3)
    expect(n[0]).toMatchObject({ key: 'replace:PANT-001', title: 'Dark jeans', why: 'Too worn: worn-through knee' })
    expect(n.filter((x) => x.type === 'PANT')).toHaveLength(1)
  })
  it('hides what was put off', () => {
    const d = closet([item('PANT-001', 'PANT', 'DENIM', { condition: 'WORN' })])
    d.prefs.shopHide = { 'replace:PANT-001': '2027-02-01' }
    expect(needs(d, '2027-01-02').some((n) => n.key === 'replace:PANT-001')).toBe(false)
    expect(needs(d, '2027-02-02')[0].key).toBe('replace:PANT-001')
  })
  it('knows what kind of piece is asked for', () => {
    expect(['thick dark jeans', 'swim shorts', 'shorts', 'sweatshirt', 'T-shirt', 'oxford shirt', 'winter boots', 'something nice'].map(typeOf)).toEqual(['PANT', 'SWIM', 'SHORT', 'LAYER', 'TEE', 'SHIRT', 'SHOE', undefined])
  })
  it('asks for quality under his own limit, in his country\'s money', () => {
    const d = emptyData()
    d.profile = { ...defaultProfile(), location: { name: 'Somewhere', lat: 1, lon: 1, country: 'CA' } }
    const t = shopPrompt(askedFor('dark jeans'), d)
    expect(t).toContain('under $140 in Canadian dollars')
    expect(t).toContain('"dark jeans"')
    expect(t).toContain('never state a price')
  })
  it('never shows a price or an address the model made up', () => {
    const p = cleanPicks({ picks: [
      { brand: 'Acme', product: 'Acme Heavy Jean, indigo', why: 'Dense 14 oz denim holds its shape. On sale for $89.', size: '34x30' },
      { brand: 'Acme', product: 'Heavy Jean, indigo', why: 'Same one again.' }, { brand: 'Other', product: 'www.other.com jean', why: 'x' }, { brand: 'Third', product: 'Straight Jean', why: 'Sturdy.', size: 'N/A' }] })
    expect(p).toEqual([{ brand: 'Acme', product: 'Heavy Jean, indigo', why: 'Dense 14 oz denim holds its shape.', size: '34x30' }, { brand: 'Third', product: 'Straight Jean', why: 'Sturdy.' }])
    expect(cleanPicks(undefined)).toEqual([])
  })
  it('opens live shops for the exact product', () => {
    expect(shopsUrl({ brand: 'Acme', product: 'Heavy Jean' }, 'CA')).toBe('https://www.google.com/search?q=Acme+Heavy+Jean&tbm=shop&gl=ca')
  })
})

describe('too worn', () => {
  const today = '2027-01-10'
  it('notes only what is clearly worn out, the worst first', () => {
    const batch = [{ key: 'a', wear: 9 }, { key: 'b', wear: 8 }, { key: 'c', wear: 10 }, { key: 'd', wear: 9 }, { key: 'e' }]
    expect([...noteFor(batch, 1)]).toEqual(['c'])
    expect([...noteFor(batch, 2)]).toEqual(['c', 'a'])
    expect([...noteFor(batch, 0)]).toEqual([])
    expect([...noteFor([{ key: 'a', wear: 9, wearOk: true }, { key: 'b', wear: 9, noted: true }], 2)]).toEqual([])
  })
  it('one a week for nine months from his first piece, then two', () => {
    expect(perWeek(undefined, today)).toBe(1)
    expect(['2027-01-01', '2027-09-30', '2027-10-01', '2028-05-01'].map((d) => perWeek('2027-01-01', d))).toEqual([1, 1, 2, 2])
    expect(notesLeft([], '2027-01-01', today)).toBe(1)
    expect(notesLeft(['2027-01-04'], '2027-01-01', today)).toBe(0)
    expect(notesLeft(['2027-01-03'], '2027-01-01', today)).toBe(1)
    expect(notesLeft(['2027-11-01'], '2027-01-01', '2027-11-03')).toBe(1)
    expect(notesLeft(['2027-11-01', '2027-11-02'], '2027-01-01', '2027-11-03')).toBe(0)
  })
  it('lets the others wait, one a week, and never mentions them before their turn', () => {
    let d = { ...emptyData(), items: [
      item('TEE-001', 'TEE', 'GREY', { wearWaiting: 9, wornNote: 'thin elbows' }), item('TEE-002', 'TEE', 'GREY', { wearWaiting: 10, wornNote: 'torn hem' }),
      item('PANT-001', 'PANT', 'DENIM', { condition: 'WORN' })] }
    d.prefs.wornAlerts = ['2027-01-08']
    expect(nextNote(d, today)).toBe(d)
    expect(needs(d, today).map((n) => n.key)).toEqual(['replace:PANT-001'])
    d = nextNote(d, '2027-01-15')
    expect(d.items.map((i) => [i.condition, i.notedOn])).toEqual([['GOOD', undefined], ['WORN', '2027-01-15'], ['WORN', undefined]])
    expect(nextNote(d, '2027-01-16')).toBe(d)
    expect(nextNote(d, '2027-01-22').items[0].condition).toBe('WORN')
  })
  it('says it plainly', () => {
    expect(wornText('frayed collar.')).toBe('Too worn: frayed collar. Time to replace it.')
    expect(wornText()).toBe('Too worn. Time to replace it.')
  })
  it('wears a worn-out piece only when there is nothing better', () => {
    const c = [item('TEE-001', 'TEE', 'GREY', { condition: 'WORN' }), item('TEE-002', 'TEE', 'GREY', { lastWorn: '2027-01-09' }), item('PANT-001', 'PANT', 'DENIM'), item('SHOE-001', 'SHOE', 'BLACK')]
    const cond = { band: 'WARM', layer: 'NONE', rainy: false, known: true } as const
    expect(pick(c, [], emptyPrefs(), today, 'WFH', cond).outfits[0].topId).toBe('TEE-002')
    expect(pick([c[0], c[2], c[3]], [], emptyPrefs(), today, 'WFH', cond).outfits[0].topId).toBe('TEE-001')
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

describe('starter notes', () => {
  // Made-up numbers: the real notes are private and never go in this repository.
  const note = "Starter notes\nCity: Springfield, IL\nHeight: 6’1.5” (to confirm)\n• Waist: 33 (to confirm)\n- Inseam: 34\nTops: M (to confirm)\nRise: mid-high\nFit: Regular\nShow off: Long legs.\nLength: Hem to one light break.\nHello there: ignore me\nWaist size 99"
  it('reads a pasted message, smart quotes and all', () => {
    const s = parseStarter(note)
    expect(s.city).toBe('Springfield, IL')
    expect(s.patch).toMatchObject({ heightFt: 6, heightIn: 1.5, waist: 33, inseam: 34, shirtSize: 'M', poloSize: 'M', teeSize: 'M', rise: 'Mid-high', fitOverall: 'Regular', fitNotes: ['Show off: Long legs.', 'Length: Hem to one light break.'] })
    expect(s.unconfirmed.sort()).toEqual(['heightFt', 'poloSize', 'shirtSize', 'teeSize', 'waist'])
    expect(parseStarter('hi, how are you?').count).toBe(0)
  })
  it('never overwrites what he set himself', () => {
    const p = applyStarter({ ...defaultProfile(), waist: 34, rise: 'High' }, parseStarter(note))
    expect(p).toMatchObject({ waist: 34, rise: 'High', inseam: 34, heightFt: 6 })
    expect(p.unconfirmed).not.toContain('waist')
  })
  it('tells the shopper what is a guess, and asks him to check the sizes that matter', () => {
    const d = { ...emptyData(), profile: applyStarter(defaultProfile(), parseStarter(note)) }
    const t = shopPrompt(askedFor('dark jeans'), d)
    expect(t).toContain('may be off: height, waist')
    expect(t).toContain('Fit notes: Show off: Long legs.')
    expect(toCheck(d.profile, 'PANT')).toEqual(['waist'])
    expect(toCheck(d.profile, 'SHOE')).toEqual([])
  })
  it('travels in a link, accents and all, with the city ready to use', () => {
    const text = "City:Zoë Town, Somewhere @39.8,-89.65,US\nHeight:6'1\"?\nWaist:33?\nInseam:34"
    const link = 'https://example.com/app/' + linkFor(text)
    expect(notesIn(link)).toBe(text)
    expect(notesIn('https://example.com/app/#s=%%%')).toBeUndefined()
    const p = applyStarter(defaultProfile(), parseStarter(link))
    expect(p).toMatchObject({ heightFt: 6, heightIn: 1, waist: 33, inseam: 34, location: { name: 'Zoë Town, Somewhere', lat: 39.8, lon: -89.65, country: 'US' } })
    expect(p.unconfirmed).toEqual(['heightFt', 'waist'])
  })
})
