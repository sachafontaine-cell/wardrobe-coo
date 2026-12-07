// Magazine: a fresh issue of real outfit photos every few days, picked for Sacha's
// style. Photos are found by Brave image search (or article previews without a key),
// checked by Gemini against the profile, and shown from their own sites: the issue
// keeps links and captions only, never copies of the photos.
import { type Look, type Profile } from './model'
import { GeminiError, generate, parseLoose, withModels } from './gemini'
import { type FoundImage, SCRIPT_VERSION, pagePreviews, scriptVersion, searchImages } from './google'
import { cacheGet, cacheSet, getSettings } from './settings'
import { daysBetween, todayStr } from './dates'

export const ISSUE_DAYS = 3
export const ISSUE_SIZE = 12

export interface Issue { n: number; built: string; looks: Look[] }
export interface Story { section: string; query: string }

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

/** The issue's stories: icons, the piece being shopped for, and an everyday look. Plain searches, no AI needed. */
export function storiesFor(p: Profile, n: number, today = todayStr()): Story[] {
  const year = today.slice(0, 4)
  const sea = season(today)
  const out: Story[] = iconsFor(p, n).map((who) => ({ section: who, query: `${who} street style ${year} outfit` }))
  const piece = p.lookingFor.replace(/,?\s*(up to|under|max|budget)?\s*\$\s*\d[\d,]*.*$/i, '').trim()
  if (piece) {
    out.push({ section: `Shopping for: ${piece}`, query: `men's ${piece} outfit street style over 40` })
    out.push({ section: `Shopping for: ${piece}`, query: `men's ${piece} ${sea} outfit ${p.coreColors.slice(0, 2).join(' ')}` })
  }
  const mood = n % 2 ? 'smart casual weekend' : 'relaxed tailoring'
  out.push({ section: 'Your palette', query: `men's ${mood} ${sea} outfit ${p.coreColors.slice(0, 3).join(' ')} over 40` })
  return out
}

const normUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '')

/** One candidate per page and image, at most `perStory` per story. */
export function dedupe(found: FoundImage[], perStory = 6): FoundImage[] {
  const seen = new Set<string>()
  const count = new Map<number, number>()
  return found.filter((f) => {
    const keys = [f.page, f.image].filter(Boolean).map(normUrl)
    if (keys.some((k) => seen.has(k))) return false
    if ((count.get(f.q) ?? 0) >= perStory) return false
    keys.forEach((k) => seen.add(k))
    count.set(f.q, (count.get(f.q) ?? 0) + 1)
    return true
  })
}

export interface Verdict { i: number; keep: boolean; score: number; caption: string; pieces: string[]; who?: string }

/** Picks the best looks: kept, scored high, varied across stories, best first. */
export function choose(verdicts: Verdict[], storyOf: (i: number) => number, size = ISSUE_SIZE, perStory = 3): Verdict[] {
  const ok = verdicts.filter((v) => v.keep && v.score >= 6 && v.caption).sort((a, b) => b.score - a.score)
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
    `Fit: ${p.fitOverall}, never boxy or muscle-tight. Style: ${p.styleWords.join(', ')}. Hard nos: ${p.hardNos.join(', ')}.`,
    `Avoids: ${p.fabricReject.slice(0, 4).join(', ')}; never irons. No cargo shorts, no athletic logos outside the gym.`,
  ].join('\n')
}

/** Gemini looks at each thumbnail (or title) and says whether it suits Sacha, and why. */
async function judge(key: string, model: string, p: Profile, cands: FoundImage[], stories: Story[]): Promise<Verdict[]> {
  const parts: object[] = [{ text: `You are the editor of Sacha's personal style magazine. For each numbered candidate photo, decide if it is a real, clear photo of a man's full or three-quarter OUTFIT that Sacha could wear and that suits him.

${styleBrief(p)}

Reject: no person or outfit visible, collages, product flat-lays, text-heavy graphics, women's looks, red-carpet gowns or costumes, loud colors or patterns, off-palette near the face, logos, anything boxy, anything that breaks a hard no, and duplicates of the same photo.
Score 0-10 for how well it suits him (palette 40%, fit 25%, wearable for his life 20%, timeless 15%).
caption: one sentence, max 18 words, saying why it suits him or the one swap that would make it his (e.g. "Swap the white tee for cream").
pieces: the 2-5 garments and shoes worn, plainly named with color (e.g. "olive overshirt").
who: the man's name only if the candidate's story is about him and it is clearly him; else omit.

If a candidate has no photo attached, judge from its title and site alone: keep it only if the title clearly describes a suitable men's outfit, and score it at most 7.

Answer only JSON: {"looks":[{"i":0,"keep":true,"score":8,"caption":"…","pieces":["…"],"who":"…"}]} with one entry per candidate.` }]
  cands.forEach((c, i) => {
    parts.push({ text: `Candidate ${i} (story: ${stories[c.q]?.section ?? ''}; page title: ${c.title.slice(0, 120)}; site: ${c.source})` })
    if (c.data && c.mime) parts.push({ inline_data: { mime_type: c.mime, data: c.data } })
  })
  const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }
  let j: any
  for (let attempt = 0; ; attempt++) {
    try { j = await withModels(key, model, (m) => generate(key, m, body, { timeoutMs: 120000 })); break } catch (e) {
      const err = e as GeminiError
      if (!err.retryable || attempt >= 1) throw err
      await new Promise((res) => setTimeout(res, err.status === 429 ? 20000 : 4000))
    }
  }
  const raw = (j?.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? '').join('')
  const parsed = parseLoose(raw) as { looks?: Partial<Verdict>[] } | undefined
  return (parsed?.looks ?? []).filter((v) => typeof v.i === 'number' && v.i >= 0 && v.i < cands.length).map((v) => ({
    i: v.i!, keep: !!v.keep, score: Number(v.score) || 0, caption: String(v.caption ?? '').trim(),
    pieces: Array.isArray(v.pieces) ? v.pieces.map(String).slice(0, 5) : [], who: v.who ? String(v.who) : undefined,
  }))
}

/** Without a Brave key: Gemini searches the web for articles showing each story's look. */
async function findArticles(key: string, model: string, stories: Story[]): Promise<{ url: string; q: number }[]> {
  const out: { url: string; q: number }[] = []
  for (const [q, s] of stories.entries()) {
    const body = {
      contents: [{ role: 'user', parts: [{ text: `Find 3 recent articles or street-style pages with photos of this men's look: ${s.query}. List their titles.` }] }],
      tools: [{ google_search: {} }],
    }
    try {
      const j = await withModels(key, model, (m) => generate(key, m, body, { timeoutMs: 60000 }))
      const chunks: { web?: { uri?: string } }[] = j?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []
      chunks.map((c) => c.web?.uri).filter(Boolean).slice(0, 4).forEach((url) => out.push({ url: url!, q }))
    } catch { /* skip this story */ }
  }
  return out
}

export interface BuildOpts { geminiKey: string; model: string; braveKey?: string; onStatus?: (s: string) => void }

/** Builds a new issue and saves it. */
export async function buildIssue(p: Profile, o: BuildOpts, today = todayStr()): Promise<Issue> {
  const prev = getIssue()
  const n = (prev?.n ?? 0) + 1
  const stories = storiesFor(p, n, today)
  o.onStatus?.('Finding photos…')
  let found: FoundImage[]
  if (o.braveKey) {
    found = await searchImages(stories.map((s) => s.query), o.braveKey, 8)
  } else {
    const arts = await findArticles(o.geminiKey, o.model, stories)
    const prevs = await pagePreviews(arts.map((a) => a.url))
    found = prevs.map((f) => ({ ...f, q: arts[f.q]?.q ?? 0 }))
  }
  const cands = dedupe(found.filter((f) => f.data || !o.braveKey))
  if (!cands.length) throw new Error('No photos came back. Try again later.')
  o.onStatus?.(`Picking the best of ${cands.length} photos…`)
  const verdicts = await judge(o.geminiKey, o.model, p, cands, stories)
  const picked = choose(verdicts, (i) => cands[i].q)
  if (!picked.length) throw new Error('None of the photos suited you this time. Try again later.')
  const looks: Look[] = picked.map((v) => {
    const c = cands[v.i]
    const section = stories[c.q]?.section ?? ''
    return {
      id: `${today}-${n}-${v.i}`, section: v.who && !section.startsWith('Shopping') ? v.who : section,
      image: c.image, thumb: c.thumb, page: c.page, source: c.source.replace(/^www\./, ''), caption: v.caption, pieces: v.pieces, who: v.who,
    }
  })
  const issue: Issue = { n, built: today, looks }
  cacheSet(KEY, issue)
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

/** 'ok', or what's missing before the Magazine can work. */
export type Ready = 'ok' | 'gemini' | 'google' | 'script'
let checked: { url: string; v: number } | undefined = cacheGet('scriptVersion')
export async function readiness(): Promise<Ready> {
  const s = getSettings()
  if (!s.geminiKey || !s.geminiModel) return 'gemini'
  if (!s.google) return 'google'
  if (checked?.url !== s.google.url || checked.v < SCRIPT_VERSION) {
    try { checked = { url: s.google.url, v: await scriptVersion() }; cacheSet('scriptVersion', checked) } catch { return 'ok' } // offline: try the build anyway
  }
  return checked.v >= SCRIPT_VERSION ? 'ok' : 'script'
}

const friendly = (e: unknown): string => {
  const m = String((e as Error)?.message ?? e)
  if (m.includes('bad_key')) return 'Brave didn\'t accept your key. Check it in Profile > Magazine photos.'
  if (m.includes('unknown_action')) return 'Your Google script needs the Magazine update. See Profile > Google Calendar.'
  if (m.includes('denied')) return 'Your Google script was re-paired elsewhere. Reconnect it in Profile.'
  return m || 'Couldn\'t build the issue.'
}

/** Builds a new issue if one is due (or if forced). Safe to call often. */
export async function ensureIssue(p: Profile, force = false): Promise<void> {
  if (state.building || (!force && !issueDue(getIssue()))) return
  if ((await readiness()) !== 'ok') return
  const s = getSettings()
  set({ building: true, status: 'Starting your new issue…', error: '' })
  try {
    await buildIssue(p, { geminiKey: s.geminiKey!, model: s.geminiModel!, braveKey: s.braveKey, onStatus: (status) => set({ status }) })
    set({ building: false, status: '', error: '' })
  } catch (e) {
    set({ building: false, status: '', error: friendly(e) })
  }
}
