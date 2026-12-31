// Shop: what to buy next, and three good picks for it. Gemini knows products but can't see
// today's prices or stock, so no price or shop address of its is ever shown. Every pick opens
// a Google Shopping search for that exact product in the owner's country, which has both.
import { type AppData, type Item, type ItemType, type Profile, profileOf, typeLabel } from './model'
import { GeminiError, generate, parseLoose, withModels } from './gemini'
import { profileText } from './ask'
import { TARGETS } from './review'
import { cacheGet, cacheSet } from './settings'

export interface Need { key: string; type?: ItemType; title: string; why: string; replaces?: string }
export interface Pick { brand: string; product: string; why: string; size?: string }
export interface Found { at: string; picks: Pick[] }

const ONE: Record<ItemType, string> = {
  POLO: 'a polo', TEE: 'a tee', SHIRT: 'a shirt', PANT: 'pants or jeans', SHORT: 'shorts', LAYER: 'a layer', SUIT: 'a suit', SHOE: 'shoes',
  SWIM: 'swim shorts', WORKOUT: 'workout gear', ACCESSORY: 'an accessory',
}
/** Gaps are only worth mentioning once the closet is really in the app. */
const ENOUGH = 8

export const needFor = (i: Item): Need => ({ key: `replace:${i.id}`, type: i.type, title: i.name, why: i.condition === 'WORN' ? `Too worn${i.wornNote ? `: ${i.wornNote}` : ''}` : 'Replace it', replaces: i.id })

/** What to buy next: worn-out pieces first, then what the closet is short of. Three at most. */
export function needs(d: AppData, today: string): Need[] {
  const hidden = (k: string) => (d.prefs.shopHide?.[k] ?? '') > today
  const active = d.items.filter((i) => i.status === 'ACTIVE')
  const worn = active.filter((i) => i.condition === 'WORN').map(needFor).filter((n) => !hidden(n.key))
  const covered = new Set(worn.map((n) => n.type))
  const short = active.length < ENOUGH ? [] : TARGETS
    .map(({ type, target }) => ({ type, target, have: active.filter((i) => i.type === type && i.condition !== 'WORN').length }))
    .filter((g) => g.have < g.target && !['SWIM', 'WORKOUT'].includes(g.type) && !covered.has(g.type) && !hidden(`gap:${g.type}`))
    .sort((a, b) => a.have / a.target - b.have / b.target)
    .map((g): Need => ({ key: `gap:${g.type}`, type: g.type, title: ONE[g.type].replace(/^./, (c) => c.toUpperCase()), why: g.have ? `You have ${g.have}. ${g.target} covers two weeks.` : 'You have none yet.' }))
  return [...worn, ...short].slice(0, 3)
}

const WORDS: [RegExp, ItemType][] = [
  [/\bpolos?\b/i, 'POLO'], [/\b(sweat|over)shirts?\b|jacket|coat|parka|blazer|sweater|hoodie|cardigan|vest/i, 'LAYER'], [/\bt-?shirts?\b|\btees?\b/i, 'TEE'],
  [/swim|trunks/i, 'SWIM'], [/\bshorts\b/i, 'SHORT'], [/jeans?|denim|pants?|chinos?|trousers?/i, 'PANT'], [/shoes?|sneakers?|boots?|loafers?|sandals?/i, 'SHOE'],
  [/\bsuits?\b/i, 'SUIT'], [/shirts?|button-?down|oxford/i, 'SHIRT'], [/gym|workout|running/i, 'WORKOUT'], [/belt|hat|scarf|gloves?|socks?|watch|tie\b/i, 'ACCESSORY'],
]
export const typeOf = (text: string): ItemType | undefined => WORDS.find(([re]) => re.test(text))?.[1]
export const askedFor = (text: string): Need => ({ key: `ask:${text.trim().toLowerCase().slice(0, 60)}`, type: typeOf(text), title: text.trim(), why: '' })

const COUNTRY: Record<string, { name: string; money: string }> = { CA: { name: 'Canada', money: 'Canadian dollars' }, US: { name: 'the United States', money: 'US dollars' } }
export const limitFor = (n: Need, p: Profile): number | undefined => (n.type ? p.budget[n.type] : undefined)

export function shopPrompt(n: Need, d: AppData, skip: string[] = []): string {
  const p = profileOf(d)
  const c = COUNTRY[p.location.country ?? '']
  const limit = limitFor(n, p)
  const old = n.replaces ? d.items.find((i) => i.id === n.replaces) : undefined
  const mates = d.items.filter((i) => i.status === 'ACTIVE' && i.condition !== 'WORN' && i.id !== n.replaces).slice(0, 40).map((i) => i.name)
  return `You are Jean-Marie's personal shopper. Suggest exactly 3 products to buy: ${n.type ? `${ONE[n.type]}${n.replaces || n.key.startsWith('gap:') ? '' : ` ("${n.title}")`}` : `"${n.title}"`}.
${old ? `It replaces: ${old.name}${old.brand ? ` by ${old.brand}` : ''}${old.wornNote ? `, now too worn (${old.wornNote})` : ''}. Same job in the closet, but better looking and longer lasting.\n` : ''}
What makes a good pick, in this order:
1. Quality that lasts: sturdy fabric with real weight, strong stitching, shape kept after many washes. Mid-weight or heavier denim, dense cotton tees and knits, real leather or solid soles. No thin fast fashion.
2. Stylish now: clean, modern and grown-up, dark or versatile colors, no big logos, no fads.
3. Fair price: ${limit ? `its normal full price must be under $${limit}${c ? ` in ${c.money}` : ''}` : 'solid mid-range, never designer prices'}. Good value over prestige. Prefer a lower price when quality is equal.
4. Right for his body: pick a cut made for his height, build and measurements (rise, room in the seat and thigh, leg shape, body and sleeve length), in a size and length that maker really offers. Follow his fit notes. Never mention his body or weight; just say what the cut does well.
5. Sold in ${c ? c.name : p.location.name || 'his country'} by well-known shops or the brand's own site${p.location.country === 'CA' ? '. Prefer brands that sell in Canada without import fees' : ''}.

Real, current products only: exact brand and model names you are sure of, from core lines that stay in the range year after year. Three different brands. If unsure a product exists, choose another.
${skip.length ? `Already suggested, don't repeat: ${skip.join('; ')}.\n` : ''}
You can't see today's prices or stock: never state a price, a discount, availability or a web address.

About him:
${profileText(p)}
Most he spends on one piece: ${limit ? `$${limit}` : 'mid-range'}.
Goes with: ${mates.join(', ') || 'closet not photographed yet'}.

For each pick: brand; product (exact model name, with color, without the brand); why (one sentence, 18 words or fewer, speaking to him as "you", with the fabric or build detail that makes it good); size (the size and length to order from his sizes, or empty if they aren't set).`
}

const SCHEMA = { type: 'OBJECT', required: ['picks'], properties: { picks: { type: 'ARRAY', items: { type: 'OBJECT', required: ['brand', 'product', 'why'],
  properties: { brand: { type: 'STRING' }, product: { type: 'STRING' }, why: { type: 'STRING' }, size: { type: 'STRING' } } } } } }

/** Keeps complete, different picks, and drops any sentence that states a price or an address anyway. */
export function cleanPicks(raw: unknown, skip: string[] = []): Pick[] {
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '')
  const list = (raw as { picks?: unknown[] } | undefined)?.picks
  const seen = new Set(skip.map((x) => x.toLowerCase()))
  const banned = /\$|€|https?:|www\.|\b\d+ ?(dollars|cad|usd)\b|on sale|in stock|% off/i
  return (Array.isArray(list) ? list : []).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>
    const brand = s(o.brand, 40)
    let product = s(o.product, 80)
    if (brand && product.toLowerCase().startsWith(brand.toLowerCase() + ' ')) product = product.slice(brand.length).trim()
    const id = `${brand} ${product}`.toLowerCase()
    if (!brand || !product || banned.test(product) || seen.has(id)) return []
    seen.add(id)
    const why = s(o.why, 160).split(/(?<=[.!])\s+/).filter((t) => !banned.test(t)).join(' ')
    const size = s(o.size, 30)
    return [{ brand, product, why, ...(size && !/^(n\/?a|none|unknown|not set|empty)$/i.test(size) ? { size } : {}) }]
  }).slice(0, 3)
}

/** Sizes this kind of piece depends on that he hasn't checked yet. */
export function toCheck(p: Profile, type?: ItemType): string[] {
  const legs = ['waist', 'inseam', 'pantSize', 'shortSize']
  const top = ['chest', 'neck', 'sleeve', 'shirtSize', 'poloSize', 'teeSize']
  const keys = type === 'SHOE' ? ['shoeSize'] : type === 'ACCESSORY' ? [] : type && ['PANT', 'SHORT', 'SWIM'].includes(type) ? legs : type && ['TEE', 'POLO', 'SHIRT', 'LAYER'].includes(type) ? top : [...legs, ...top]
  return (p.unconfirmed ?? []).filter((k) => keys.includes(k))
}

/** Google Shopping for one exact product, in the owner's country: live prices, stock and shops. */
export function shopsUrl(p: { brand?: string; product: string }, country?: string): string {
  const u = new URL('https://www.google.com/search')
  u.searchParams.set('q', [p.brand, p.product].filter(Boolean).join(' '))
  u.searchParams.set('tbm', 'shop')
  if (country) u.searchParams.set('gl', country.toLowerCase())
  return u.toString()
}

const CACHE = 'shop'
export const foundFor = (key: string): Found | undefined => cacheGet<Record<string, Found>>(CACHE)?.[key]
function remember(key: string, f: Found) {
  const all = Object.entries({ ...(cacheGet<Record<string, Found>>(CACHE) ?? {}), [key]: f })
  cacheSet(CACHE, Object.fromEntries(all.sort((a, b) => a[1].at.localeCompare(b[1].at)).slice(-10)))
}

export async function findPicks(key: string, model: string, n: Need, d: AppData, more = false): Promise<Found> {
  const skip = more ? (foundFor(n.key)?.picks ?? []).map((p) => `${p.brand} ${p.product}`) : []
  const body = { contents: [{ role: 'user', parts: [{ text: shopPrompt(n, d, skip) }] }], generationConfig: { temperature: 0.6, responseMimeType: 'application/json', responseSchema: SCHEMA } }
  const j = await withModels(key, model, (m) => generate(key, m, body, { timeoutMs: 60000 }))
  const text = (j?.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? '').join('')
  const picks = cleanPicks(parseLoose(text), skip)
  if (!picks.length) throw new GeminiError('No good picks came back. Try again.')
  const found = { at: new Date().toISOString(), picks }
  remember(n.key, found)
  return found
}

/** A short name for a type, for the budget list. */
export const budgetLabel = (t: ItemType) => (t === 'PANT' ? 'Pants and jeans' : typeLabel(t))
