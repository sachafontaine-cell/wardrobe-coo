// Magazine: a fresh issue of real outfit photos every few days, picked for Sacha's
// style. With the photo helper, photos come from GQ's and Esquire's style feeds; openly
// licensed photos from Wikimedia Commons and Openverse fill in (no keys needed). Gemini
// ranks them against the profile, and every look credits and links to its source.
import { type Look, type Profile } from './model'
import { GeminiError, generate, parseLoose, withModels } from './gemini'
import { type Photo, commons, openverse, withThumbs } from './photos'
import { type WebStats, editorialPhotos, emptyStats, lastStats } from './editorial'
import { cacheGet, cacheSet, getSettings } from './settings'
import { daysBetween, todayStr } from './dates'

export const ISSUE_DAYS = 3
export const ISSUE_SIZE = 12

/** `web`: how the magazine search went (only when the photo helper is set up); `fromWeb`: looks that came from it. */
/** `at`: when it was built; `nightly`: built overnight on GitHub rather than on the phone. */
export interface Issue { n: number; built: string; looks: Look[]; web?: WebStats & { error?: string }; fromWeb?: number; at?: string; nightly?: boolean }
/** A story's searches: Commons and Openverse need no setup; `web` runs only with the photo helper script. */
export interface Story { section: string; commons?: string; openverse?: string; web: string; match?: string; icon?: boolean }

const KEY = 'magazine'
export const getIssue = (): Issue | undefined => cacheGet<Issue>(KEY)
export const issueDue = (i: Issue | undefined, today = todayStr()) => !i || daysBetween(i.built, today) >= ISSUE_DAYS

const monthYear = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
const season = (d: string) => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'fall', 'fall', 'fall', 'winter'][new Date(`${d}T12:00:00`).getMonth()]

/** Three icons per issue, rotating so each issue features different men. */
export function iconsFor(p: Profile, n: number): string[] {
  const all = p.styleIcons.filter(Boolean)
  if (all.length <= 3) return all
  return [0, 1, 2].map((k) => all[(n * 3 + k) % all.length])
}

/** Letters and spaces only, for a search box. */
const plain = (t: string) => t.replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

/** What he's shopping for, without the budget or sizes: "5–7\" shorts, up to $100" → "shorts". */
export function pieceOf(lookingFor: string): string {
  return plain(lookingFor.replace(/,?\s*(up to|under|max|budget)?\s*\$\s*\d[\d,]*.*$/i, '')).toLowerCase()
}

/** The issue's stories: three icons, the piece he's shopping for, and street style. Plain searches, no AI needed. */
export function storiesFor(p: Profile, n: number, today = todayStr()): Story[] {
  const year = today.slice(0, 4)
  const sea = season(today)
  const out: Story[] = iconsFor(p, n).map((who) => ({ section: who, icon: true, commons: `intitle:"${plain(who)}"`, openverse: plain(who), match: plain(who), web: `${plain(who)}'s off-duty style and street style, ${year}` }))
  const piece = pieceOf(p.lookingFor)
  if (piece) out.push({ section: `Shopping for: ${piece}`, commons: `men ${piece} fashion`, openverse: `men ${piece} street style`, match: piece, web: `how to wear men's ${piece}, ${sea} ${year}, grown-up and polished` })
  out.push({ section: 'Street style', commons: n % 2 ? 'intitle:"street style" men' : 'intitle:"Pitti Uomo"', web: `men's street style ${n % 2 ? 'Pitti Uomo' : 'Paris and Milan fashion week'} ${year}, smart casual, ${p.coreColors.slice(0, 2).join(' and ')}` })
  return out
}

const normUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '')

/** One candidate per page and image, at most `perStory` per story. */
export function dedupe(found: Photo[], perStory = 8): Photo[] {
  const seen = new Set<string>()
  const count = new Map<number, number>()
  return found.filter((f) => {
    // Photo addresses only: one story page holds many looks.
    const keys = [f.image, f.thumb].filter(Boolean).map(normUrl)
    if (keys.some((k) => seen.has(k))) return false
    if ((count.get(f.q) ?? 0) >= perStory) return false
    keys.forEach((k) => seen.add(k))
    count.set(f.q, (count.get(f.q) ?? 0) + 1)
    return true
  })
}

/** `keep` is worked out from the editor's checks: a man's outfit, not baggy, no coat or jacket, not an event. Full-length photos rank a little higher. */
export interface Verdict { i: number; keep: boolean; score: number; caption: string; pieces: string[]; who?: string; full?: boolean; baggy?: boolean; outerwear?: boolean; outfit?: boolean }

type Checks = Partial<Verdict> & { event?: boolean }
/** The editor answers plain yes/no checks; the rules are applied here, so they always hold. */
export function verdictOf(v: Checks): Verdict {
  const outfit = v.outfit !== false, full = v.full !== false, baggy = !!v.baggy, outerwear = !!v.outerwear
  return {
    i: v.i!, keep: outfit && !baggy && !outerwear && !v.event, score: (Number(v.score) || 0) + (full ? 0.5 : 0), caption: String(v.caption ?? '').trim(),
    pieces: Array.isArray(v.pieces) ? v.pieces.map(String).slice(0, 5) : [], who: v.who ? String(v.who) : undefined, full, baggy, outerwear, outfit,
  }
}

/** Picks the best looks: kept, scored high, varied across stories, best first. */
/** `strict`: kept and 6+; `false`: 4+; a number: at least that score. */
export function choose(verdicts: Verdict[], storyOf: (i: number) => number, size = ISSUE_SIZE, perStory = 3, strict: boolean | number = true): Verdict[] {
  const pass = (v: Verdict) => (strict === true ? v.keep && v.score >= 6 : v.score >= (strict === false ? 4 : strict))
  const ok = verdicts.filter((v) => pass(v) && v.caption).sort((a, b) => b.score - a.score)
  const count = new Map<number, number>()
  const out: Verdict[] = []
  for (const v of ok) {
    const s = storyOf(v.i)
    if ((count.get(s) ?? 0) >= perStory) continue
    count.set(s, (count.get(s) ?? 0) + 1)
    out.push(v)
    if (out.length >= size) break
  }
  return out
}

function styleBrief(p: Profile): string {
  return [
    `Sacha: 47, Silver Fox (salt-and-pepper), lives in ${p.location.name} (warm). Works from home; family weekends.`,
    `Colors (${p.colorSeason}): core ${p.coreColors.join(', ')}; accents ${p.accentColors.join(', ')}; avoid ${p.avoidColors.join(', ')}${p.blackRule ? '; no black near the face' : ''}.`,
    `Fit: ${p.fitOverall}: trim and tailored, never baggy, oversized, boxy or muscle-tight. Style: ${p.styleWords.join(', ')}: a polished, sharp silver fox, not a generic older man. Hard nos: ${p.hardNos.join(', ')}.`,
    `He doesn't need coats or jackets (he buys those once a decade). He wants mild-weather looks built on shirts, knit polos, fine knits and tailored trousers or chinos.`,
    `Avoids: ${p.fabricReject.slice(0, 4).join(', ')}; never irons. No cargo shorts, no athletic logos outside the gym.`,
  ].join('\n')
}

/** Gemini looks at each thumbnail (or title) and says whether it suits Sacha, and why. */
async function judge(key: string, model: string, p: Profile, cands: Photo[], stories: Story[]): Promise<Verdict[]> {
  const parts: object[] = [{ text: `You are the editor of Sacha's personal style magazine. Look at each numbered candidate photo and answer plain checks about it, then score how well the outfit suits him. The magazine should feel like GQ or Esquire street style and editorials.

${styleBrief(p)}

For each candidate:
outfit: true if it shows a man's real outfit (not a woman, not a product flat-lay, collage, graphic, costume, swimwear, gym or running gear, or shirtless shot).
full: true if the trousers or shorts show at least to the knee (false for waist-up, head-and-shoulders and close-up crops).
baggy: true if any piece is baggy, oversized, wide-leg, slouchy or drop-shoulder. Trim, tailored and regular-tapered fits are false.
outerwear: true if a coat, jacket, overshirt, shacket, parka, gilet, blazer or sport coat is worn. Cardigans, sweaters, knit polos and shirts are not outerwear.
event: true for red carpet, premieres, award shows, press walls and stage shots.
score: 0-10 for the outfit itself: tailored, trim fit 40%, palette 30%, wearable for his life 15%, timeless 15%. Sharp silver-fox looks score high: a fitted shirt or knit polo, a fine-gauge sweater, tapered trousers with a clean break, polished shoes or clean sneakers. Rugged workwear, dad style, loud colors or patterns, logos, black tie and anything boxy score low.
caption: one sentence, max 18 words, for Sacha: why it suits him, or the one swap that would make it his (e.g. "Swap the white tee for cream"). Never mention the photo or its crop.
pieces: the 2-5 garments and shoes worn, plainly named with color (e.g. "navy knit polo").
who: the story's man's name only if the candidate's title names him; else omit.
If a candidate has no photo attached, judge from its title alone and score it at most 6.

Answer only JSON: {"looks":[{"i":0,"outfit":true,"full":true,"baggy":false,"outerwear":false,"event":false,"score":8,"caption":"…","pieces":["…"],"who":"…"}]} with one entry per candidate.` }]
  cands.forEach((c, i) => {
    parts.push({ text: `Candidate ${i} (story: ${stories[c.q]?.section ?? ''}; title: ${c.title.slice(0, 120)})` })
    if (c.data && c.mime) parts.push({ inline_data: { mime_type: c.mime, data: c.data } })
  })
  const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }
  let j: any
  for (let attempt = 0; ; attempt++) {
    try { j = await withModels(key, model, (m) => generate(key, m, body, { timeoutMs: 120000 })); break } catch (e) {
      const err = e as GeminiError
      if (!err.retryable || attempt >= 3) throw err
      await new Promise((res) => setTimeout(res, err.status === 429 ? 20000 : 5000 * (attempt + 1)))
    }
  }
  const raw = (j?.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? '').join('')
  const parsed = parseLoose(raw) as { looks?: Checks[] } | undefined
  return (parsed?.looks ?? []).filter((v) => typeof v.i === 'number' && v.i >= 0 && v.i < cands.length).map(verdictOf)
}

/** `prev`: the last issue, when it isn't on this device (overnight builds); `save`: keep it on this device. */
export interface BuildOpts { geminiKey: string; model: string; helper?: boolean; onStatus?: (s: string) => void; prev?: Issue | null; save?: boolean; nightly?: boolean }
/** Overnight there's time to read twice as many stories and look at twice as many photos. */
const sizes = (nightly?: boolean) => nightly ? { perFeed: 12, perPage: 12, perStory: 48, pool: 160 } : { perFeed: 5, perPage: 8, perStory: 14, pool: 64 }

/** Builds a new issue and saves it. */
export async function buildIssue(p: Profile, o: BuildOpts, today = todayStr()): Promise<Issue> {
  const prev = o.prev === undefined ? getIssue() : o.prev ?? undefined
  const n = (prev?.n ?? 0) + 1
  const stories = storiesFor(p, n, today)
  const fixed = stories.length
  o.onStatus?.('Opening GQ and Esquire…')
  let webError = ''
  // Feed stories get their own section, named for the magazine ("GQ", "Esquire").
  const storyFor = (site: string) => {
    const k = stories.findIndex((st) => st.section === site)
    if (k >= 0) return k
    stories.push({ section: site, web: '' })
    return stories.length - 1
  }
  const web = o.helper ? await editorialPhotos(o.geminiKey, o.model, { searches: stories.map((st, q) => ({ q, text: st.web, match: st.match })), storyFor, perFeed: sizes(o.nightly).perFeed, perPage: sizes(o.nightly).perPage, perStory: sizes(o.nightly).perStory }).catch((e) => { webError = String((e as Error)?.message ?? e).slice(0, 120); return [] as Photo[] }) : []
  const webStats = o.helper ? { ...(webError ? emptyStats() : lastStats), ...(webError ? { error: webError } : {}) } : undefined
  o.onStatus?.('Finding photos…')
  // Commons and Openverse are mostly event photos, so with magazine photos they only fill in when there are few.
  // Overnight, Pitti Uomo and street-style photos join in: tailored menswear the feeds are short of in winter.
  const street = stories.findIndex((st) => st.section === 'Street style')
  const open = web.length >= 24 && !o.nightly ? [] : await Promise.all([
    ...stories.slice(0, fixed).flatMap((st, q) => [
      st.commons ? commons(q, st.commons).catch(() => [] as Photo[]) : Promise.resolve([] as Photo[]),
      st.openverse && !web.length ? openverse(q, st.openverse) : Promise.resolve([] as Photo[]),
    ]),
    ...(o.nightly && street >= 0 ? ['intitle:"Pitti Uomo"', 'intitle:"street style" men', 'intitle:"Pitti" menswear'].map((q) => commons(street, q, 40).catch(() => [] as Photo[])) : []),
  ])
  // Editorial photos first; then portrait photos, which show outfits best; shuffled so issues differ.
  // Photos from the last issue go to the back, so a new issue looks new.
  const before = new Set((prev?.looks ?? []).flatMap((l) => [l.image, l.thumb]))
  const order = (list: Photo[]) => list.map((f) => ({ f, r: (before.has(f.image) || before.has(f.thumb) ? 10 : 0) + (f.data ? 0 : 2) + (f.portrait ? 0 : 1) + Math.random() * 0.9 })).sort((x, y) => x.r - y.r).map((x) => x.f)
  const size = sizes(o.nightly)
  // Overnight, a quarter of the photos looked at are kept for street style.
  const pool = o.nightly
    ? dedupe([...order(web).slice(0, size.pool * 3 / 4), ...order(open.flat())], size.perStory).slice(0, size.pool)
    : dedupe(order([...web, ...open.flat()]), o.helper ? size.perStory : 10).slice(0, size.pool)
  if (!pool.length) throw new Error('No photos came back. Check your connection and try again.')
  o.onStatus?.(`Looking at ${pool.length} photos…`)
  const cands = [...pool.filter((c) => c.data), ...(await withThumbs(pool.filter((c) => !c.data))).filter((c) => c.data)]
  if (!cands.length) throw new Error('The photos wouldn\'t load. Try again later.')
  o.onStatus?.(`Picking the best of ${cands.length} photos…`)
  const verdicts: Verdict[] = []
  for (let k = 0; k < cands.length; k += 16) {
    const batch = cands.slice(k, k + 16)
    try {
      const v = await judge(o.geminiKey, o.model, p, batch, stories)
      verdicts.push(...v.map((x) => ({ ...x, i: x.i + k })))
    } catch (e) {
      o.onStatus?.(`A batch of photos couldn't be judged: ${String((e as Error)?.message ?? e).slice(0, 100)}`)
      if (!verdicts.length && k + 16 >= cands.length) throw e
    }
  }
  // Ranked, not rejected: the best looks first, then the nearest misses, so every issue is full.
  // A photo from the last issue only comes back if nothing else is left.
  const fresh = verdicts.filter((v) => !before.has(cands[v.i].image) && !before.has(cands[v.i].thumb))
  const picked: Verdict[] = []
  const fill = (from: Verdict[], perStory: number, strict: boolean | number) => {
    if (picked.length >= ISSUE_SIZE) return
    const have = new Set(picked.map((v) => v.i))
    const count = new Map<number, number>()
    picked.forEach((v) => count.set(cands[v.i].q, (count.get(cands[v.i].q) ?? 0) + 1))
    const left = from.filter((v) => !have.has(v.i))
    // Each pass keeps the story mix: room left per story is perStory minus what it already has.
    for (const v of choose(left, (i) => cands[i].q, ISSUE_SIZE * 2, perStory, strict)) {
      const q = cands[v.i].q
      if ((count.get(q) ?? 0) >= perStory) continue
      count.set(q, (count.get(q) ?? 0) + 1)
      picked.push(v)
      if (picked.length >= ISSUE_SIZE) break
    }
  }
  // Only looks the editor kept (none baggy, no coats or jackets) fill the issue; the rest only if it would be nearly empty.
  const kept = (l: Verdict[]) => l.filter((v) => v.keep)
  fill(fresh, o.helper ? 4 : 3, true)
  // No one source takes over the issue: at most 4 looks per story while it can still fill.
  fill(kept(fresh), 4, 6)
  fill(kept(fresh), 4, 5)
  fill(kept(verdicts), 4, 5)
  if (picked.length < 8) fill(kept(verdicts), 6, 5)
  // Only if the issue would be nearly empty: weaker looks that still follow his rules.
  if (picked.length < 6) fill(kept(verdicts), ISSUE_SIZE, 3)
  if (picked.length < 6) fill(verdicts.filter((v) => v.outfit && !v.baggy && !v.outerwear), ISSUE_SIZE, 3)
  o.onStatus?.(`Judged ${verdicts.length}: ${verdicts.filter((v) => v.keep).length} kept, ${verdicts.filter((v) => v.baggy).length} baggy, ${verdicts.filter((v) => v.outerwear).length} with outerwear, ${verdicts.filter((v) => !v.full).length} cropped.`)
  if (!picked.length) throw new Error(`None of the ${cands.length} photos suited you this time.`)
  const looks: Look[] = picked.map((v) => {
    const c = cands[v.i]
    const section = stories[c.q]?.section ?? ''
    return {
      id: `${today}-${n}-${v.i}`, section: stories[c.q]?.icon && !v.who ? 'Street style' : section,
      image: c.image, thumb: c.thumb, page: c.page, source: c.credit, caption: v.caption, pieces: v.pieces, who: v.who,
    }
  })
  const fromWeb = picked.filter((v) => web.includes(cands[v.i])).length
  const issue: Issue = { n, built: today, looks, web: webStats, fromWeb, at: new Date().toISOString(), ...(o.nightly ? { nightly: true } : {}) }
  if (o.save !== false) cacheSet(KEY, issue)
  return issue
}

export const issueTitle = (i: Issue) => `Issue ${i.n} · ${monthYear(i.built)}`

/** The ask that "Get this look" sends to Ask, where shopping already lives. */
export function getThisLookPrompt(l: Look, p: Profile): string {
  return `Get this look${l.who ? ` (${l.who})` : ''}: ${l.pieces.join(', ')}. Photo: ${l.page}
First, which of my items already match, by [[ID]]. Then find only the missing pieces, one product each with a link, in my palette and fit${p.lookingFor ? ` (I'm shopping for ${p.lookingFor})` : ''}. Ask me my budget for a piece if you don't know it.`
}

// ---- Background builds: one at a time, with a status the screen can show. ----
export interface BuildState { building: boolean; status: string; error: string }
let state: BuildState = { building: false, status: '', error: '' }
const listeners = new Set<() => void>()
const set = (s: Partial<BuildState>) => { state = { ...state, ...s }; listeners.forEach((l) => l()) }
export const buildState = () => state
export function onBuild(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l) } }

/** 'ok', or what's missing before the Magazine can work. Only Gemini is needed. */
export type Ready = 'ok' | 'gemini'
export async function readiness(): Promise<Ready> {
  const s = getSettings()
  return s.geminiKey && s.geminiModel ? 'ok' : 'gemini'
}

const friendly = (e: unknown): string => String((e as Error)?.message ?? e) || 'Couldn\'t build the issue.'

const ADOPTED = 'magazine-nightly'
/** The issue GitHub builds every night at about 2am Pacific, published beside the app. */
export const NIGHTLY_URL = 'magazine.json'

/** Tonight's issue replaces the phone's only if it's newer and hasn't been taken already. */
export function shouldAdopt(local: Issue | undefined, remote: Issue, adopted?: string): boolean {
  if (!remote?.at || !remote.looks?.length || adopted === remote.at) return false
  // A thin overnight issue (a bad night for the feeds) doesn't replace a fuller one.
  if (local && remote.looks.length < 6 && remote.looks.length < local.looks.length) return false
  return !local || (local.at ?? `${local.built}T00:00:00Z`) < remote.at
}

/** Takes tonight's issue if it's newer than the one on this phone. True if it did. */
export async function syncNightly(): Promise<boolean> {
  try {
    const r = await fetch(NIGHTLY_URL, { cache: 'no-store' })
    if (!r.ok) return false
    const remote = await r.json() as Issue
    if (!remote?.at || !Array.isArray(remote.looks) || !remote.looks.length) return false
    const local = getIssue()
    if (!shouldAdopt(local, remote, cacheGet<string>(ADOPTED))) return false
    cacheSet(KEY, { ...remote, n: (local?.n ?? 0) + 1 })
    cacheSet(ADOPTED, remote.at)
    set({})
    return true
  } catch { return false }
}

/** Builds a new issue if one is due (or if forced). Safe to call often. */
export async function ensureIssue(p: Profile, force = false): Promise<void> {
  if (state.building) return
  if (!force) await syncNightly()
  if (state.building || (!force && !issueDue(getIssue()))) return
  if ((await readiness()) !== 'ok') return
  const s = getSettings()
  set({ building: true, status: 'Starting your new issue…', error: '' })
  try {
    await buildIssue(p, { geminiKey: s.geminiKey!, model: s.geminiModel!, helper: !!s.fetcher, onStatus: (status) => set({ status }) })
    set({ building: false, status: '', error: '' })
  } catch (e) {
    const how = s.fetcher ? webSummary({ n: 0, built: '', looks: [], web: lastStats }).replace(/^No magazine looks this time\. /, '') : ''
    set({ building: false, status: '', error: [friendly(e), how && `Magazine ${how.charAt(0).toLowerCase()}${how.slice(1)}`].filter(Boolean).join(' ') })
  }
}

/** One line on how the magazine search went, so a problem can be seen and reported. */
export function webSummary(i: Issue): string {
  const w = i.web
  if (!w) return ''
  if (w.error) return `Magazine search failed: ${w.error}`
  const blocked = Object.entries(w.blocked).map(([k, n]) => `${k}${n > 1 ? ` ×${n}` : ''}`).join(', ')
  const head = i.fromWeb ? `${i.fromWeb} of ${i.looks.length} looks from magazines.` : 'No magazine looks this time.'
  const feeds = Object.entries(w.feeds ?? {}).map(([k, n]) => `${k} ${n}`).join(', ')
  return `${head} Feeds: ${feeds || 'none opened'}. ${w.pages} stories, ${w.opened} opened, ${w.photos} photos, ${w.loaded} loaded.${blocked ? ` Didn't open: ${blocked}.` : ''}`
}
