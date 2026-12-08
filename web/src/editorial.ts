// Editorial photos for the Magazine. The photo helper script (or, overnight, GitHub)
// opens the style feeds of GQ, Esquire, Mr Porter, Valet and Die, Workwear!, then the
// stories they list, and the app picks out the outfit photos. Google search adds pages only where the key includes
// it for free. Each look links back to the page it came from.
import { generate, namesFor } from './gemini'
import { fetchVia } from './fetcher'
import { type Photo, shrink } from './photos'

/** `image` is the uncropped version we try first; `original` is the address the page used. */
export interface PageImage { image: string; original: string; alt: string }
export interface PageInfo { url: string; title: string; site: string; images: PageImage[] }

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '').trim() : ''
}
const meta = (html: string, key: string) => {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if ([attr(tag, 'property'), attr(tag, 'name')].some((k) => k.toLowerCase() === key)) return attr(tag, 'content')
  }
  return ''
}
const SKIP = /\.(svg|gif)(\?|$)|logo|icon|avatar|sprite|placeholder|blank|spacer|pixel|badge|banner|qrcode|favicon|footer|\/ads?\//i

/** The biggest entry in a srcset, if it says its width. */
function bestSrc(set: string): { url: string; w: number } | undefined {
  let best: { url: string; w: number } | undefined
  for (const part of set.split(/,\s+(?=\S)/)) {
    const [url, size] = part.trim().split(/\s+/)
    const w = /^\d+w$/.test(size ?? '') ? parseInt(size) : /^[\d.]+x$/.test(size ?? '') ? parseFloat(size) * 500 : 0
    if (url && (!best || w > best.w)) best = { url, w }
  }
  return best
}

/** The uncropped version of a magazine photo: GQ's master image, Esquire's without its crop. */
export function fullFrame(u: string): string {
  const gq = u.match(/^(https?:\/\/media\.gq(?:-magazine\.co\.uk|\.com)\/photos\/[0-9a-f]+)\/.*\/([^/?]+)(\?.*)?$/i)
  if (gq) return `${gq[1]}/master/w_1200,c_limit/${gq[2]}`
  if (/^https?:\/\/hips\.hearstapps\.com\//i.test(u)) return `${u.replace(/\?.*$/, '')}?resize=1000:*`
  return u
}

const absolute = (u: string, base: string) => {
  try { const x = new URL(u, base); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : '' } catch { return '' }
}

const CDN = /(?:https?:(?:\\?\/){2}(?:media\.gq\.com|media\.gq-magazine\.co\.uk|hips\.hearstapps\.com|cache\.mrporter\.com|www\.mrporter\.com(?=(?:\\u002F|\\?\/)content))|(?<=["'])(?:\\u002F|\\?\/)content(?:\\u002F|\\?\/)images(?:\\u002F|\\?\/)cms)[^"'\s<>)\\]*(?:(?:\\u002F|\\\/)[^"'\s<>)\\]*)*/gi

/** Full-size gallery photos that GQ, Esquire and Mr Porter keep in the page's data, not in <img> tags. */
export function galleryImages(html: string, base = 'https://www.mrporter.com/'): string[] {
  const best = new Map<string, { url: string; w: number }>()
  for (const raw of html.match(CDN) ?? []) {
    const u = absolute(raw.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&'), base)
    if (!u) continue
    if (!/\.(jpe?g|webp|png)(\?|$|%)/i.test(u) || SKIP.test(u)) continue
    let key = u, url = u, w = 0
    const gq = u.match(/^(https?:\/\/media\.gq(?:-magazine\.co\.uk|\.com)\/photos\/[0-9a-f]+)\/[^?]*?\/([^/?]+)$/i)
    if (gq) {
      key = gq[1]
      w = parseInt(decodeURIComponent(u).match(/\/w_(\d+)/)?.[1] ?? '0')
    } else if (/hips\.hearstapps\.com/i.test(u)) {
      key = u.replace(/\?.*$/, '')
      url = `${key}?resize=1000:*`
      w = 1000
    } else if (/\/content\/images\/cms\//i.test(u)) {
      // Mr Porter: ".../photo.jpg/w400_q80.jpg" is a resized copy; ask for a large one.
      key = u.replace(/\/w\d+_q\d+\.\w+$/i, '')
      w = parseInt(u.match(/\/w(\d+)_q\d+\.\w+$/i)?.[1] ?? '0')
      const ext = key.match(/\.(\w+)$/)?.[1] ?? 'jpg'
      url = `${key}/w1200_q80.${ext}`
    } else key = u.replace(/\?.*$/, '')
    const prev = best.get(key)
    if (!prev || w > prev.w) best.set(key, { url, w })
  }
  return [...best.values()].filter((b) => !b.w || b.w >= 500 || b.url.includes('/content/images/cms/')).map((b) => fullFrame(b.url))
}

/** Reads a page's title, real address and its larger photos (share image first). */
export function readPage(html: string, fetchedUrl: string, maxImages = 12): PageInfo {
  const canonical = meta(html, 'og:url') || attr(html.match(/<link\b[^>]*rel=["']?canonical[^>]*>/i)?.[0] ?? '', 'href')
  const url = absolute(canonical, fetchedUrl) || fetchedUrl
  const title = decode(meta(html, 'og:title') || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '').trim()
  let site = meta(html, 'og:site_name')
  try { site ||= new URL(url).hostname.replace(/^www\./, '') } catch { /* keep empty */ }
  const images: PageImage[] = []
  const seen = new Set<string>()
  const add = (raw: string, alt: string) => {
    const original = absolute(raw, url)
    const u = fullFrame(original)
    const key = u.replace(/[?#].*$/, '')
    if (!u || SKIP.test(u) || seen.has(key)) return
    seen.add(key)
    images.push({ image: u, original, alt })
  }
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    if (images.length >= maxImages) break
    const set = attr(tag, 'srcset') || attr(tag, 'data-srcset')
    const best = set ? bestSrc(set) : undefined
    const src = best?.url || attr(tag, 'data-src') || attr(tag, 'data-lazy-src') || attr(tag, 'src')
    const w = Math.max(best?.w ?? 0, parseInt(attr(tag, 'width')) || 0)
    if (!src || src.startsWith('data:') || (w && w < 500)) continue
    if (!w && !set && !/\.(jpe?g|webp|png)(\?|$)/i.test(src)) continue
    add(src, attr(tag, 'alt'))
  }
  for (const g of galleryImages(html, url)) {
    if (images.length >= maxImages) break
    add(g, '')
  }
  // The share image last: it's often a wide crop that cuts off the legs.
  const og = meta(html, 'og:image') || meta(html, 'twitter:image')
  if (og && images.length < maxImages) add(og, title)
  return { url, title, site, images: images.slice(0, maxImages) }
}

/** Style feeds the helper opens every issue. GQ and Esquire first; the rest back them up. */
/** `list`: a section page with no feed; its story links are the ones that match. */
export const FEEDS: { site: string; url: string; only?: RegExp; list?: RegExp }[] = [
  { site: 'GQ', url: 'https://www.gq.com/feed/style/rss' },
  { site: 'Esquire', url: 'https://www.esquire.com/rss/style.xml/' },
  { site: 'Mr Porter', url: 'https://www.mrporter.com/en-us/journal/fashion', list: /\/en-[a-z]{2}\/journal\/fashion\/[a-z0-9-]+-\d{6,}/g },
  { site: 'Valet', url: 'https://www.valetmag.com/distribution/rss_style.xml', only: /\/style\// },
  { site: 'Die, Workwear!', url: 'https://dieworkwear.com/feed/' },
  { site: 'GQ UK', url: 'https://www.gq-magazine.co.uk/feed/rss', only: /\/(fashion|style|gallery)\// },
  { site: 'Esquire UK', url: 'https://www.esquire.com/uk/rss/all.xml/', only: /\/style\// },
  { site: 'Permanent Style', url: 'https://www.permanentstyle.com/feed' },
]

/** Story links on a section page that has no feed (Mr Porter's Journal), newest first, titles from their addresses. */
export function listLinks(html: string, base: string, pattern: RegExp): FeedItem[] {
  const seen = new Set<string>()
  const out: FeedItem[] = []
  for (const path of html.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').match(pattern) ?? []) {
    const link = absolute(path, base)
    if (!link || seen.has(link)) continue
    seen.add(link)
    const slug = link.replace(/-\d{6,}$/, '').split('/').pop() ?? ''
    out.push({ title: slug.replace(/-/g, ' '), link, images: [], date: 0 })
  }
  return out
}

export interface FeedItem { title: string; link: string; images: string[]; date: number }

const text = (block: string, tag: string) => {
  const m = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i'))
  return m ? decode(m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')).trim() : ''
}

/** Reads an RSS or Atom feed: each story's title, link, date and photos. */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? []
  return blocks.map((b) => {
    const link = text(b, 'link') || attr(b.match(/<link\b[^>]*>/i)?.[0] ?? '', 'href')
    const images: string[] = []
    for (const tag of b.match(/<(media:content|media:thumbnail|enclosure)\b[^>]*>/gi) ?? []) {
      const u = attr(tag, 'url'), type = attr(tag, 'type'), medium = attr(tag, 'medium')
      if (u && (!type || type.startsWith('image')) && (!medium || medium === 'image')) images.push(u)
    }
    const body = decode([text(b, 'content:encoded'), text(b, 'description'), text(b, 'content')].join(' '))
    for (const tag of body.match(/<img\b[^>]*>/gi) ?? []) { const u = attr(tag, 'src'); if (u) images.push(u) }
    const date = Date.parse(text(b, 'pubDate') || text(b, 'published') || text(b, 'updated')) || 0
    return { title: text(b, 'title').replace(/<[^>]*>/g, ''), link: link.trim(), images: [...new Set(images)], date }
  }).filter((i) => /^https?:\/\//.test(i.link))
}

const NOT_LOOKS = /red[- ]carpet|premiere|award|oscars|golden globes|grammys|met gala|best[- ]dressed|watch|fragrance|cologne|grooming|haircut|skincare|gift guide|gifts?\b|deals?\b|sales?\b|black friday|cyber monday|review|interview/i
const LOOKS = /street style|outfit|how to wear|wear|look|style|lookbook|fashion week|pitti|menswear|suit|jacket|shorts|trousers|chinos|linen|layer/i

/** The stories worth opening: newest first, outfit stories ahead of the rest, never red carpet or gift guides. */
export function pickItems(items: FeedItem[], n: number, only?: RegExp): FeedItem[] {
  return items
    .filter((i) => !NOT_LOOKS.test(i.title) && (!only || only.test(i.link)))
    .map((i, k) => ({ i, rank: (LOOKS.test(i.title) ? 0 : 1) * 1000 + k }))
    .sort((a, b) => a.rank - b.rank).slice(0, n).map((x) => x.i)
}

/** The magazines Sacha wants his looks from. */
export const MAGAZINES = ['gq.com', 'gq-magazine.co.uk', 'esquire.com', 'esquire.co.uk', 'mrporter.com']
export const isMagazine = (site: string) => MAGAZINES.some((d) => site.toLowerCase().replace(/^www\./, '').endsWith(d))

/** Gemini's Google search, only with a model whose search is included (free keys: 2.5 Flash-Lite). Stops at the first refusal. */
export async function findPages(key: string, model: string, searches: { q: number; text: string }[], perStory = 3): Promise<{ url: string; q: number; site: string }[]> {
  let names: string[] = []
  try { names = await namesFor(key) } catch { /* offline */ }
  const searchModel = ['gemini-2.5-flash-lite'].find((m) => names.includes(m)) ?? model
  const out: { url: string; q: number; site: string }[] = []
  for (const s of searches) {
    const body = {
      contents: [{ role: 'user', parts: [{ text: `Search GQ (gq.com) and Esquire (esquire.com) for ${perStory + 2} recent pages with full-length photos of men's outfits: ${s.text}. Prefer street style galleries, fashion editorials and "how to wear" stories. Avoid red carpet, premieres and award shows. List their titles.` }] }],
      tools: [{ google_search: {} }],
    }
    try {
      const j = await generate(key, searchModel, body, { timeoutMs: 45000, thinking: false })
      const chunks: { web?: { uri?: string; title?: string } }[] = j?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []
      const all = chunks.filter((c) => c.web?.uri)
      const mags = all.filter((c) => isMagazine(c.web?.title ?? ''))
      ;[...mags, ...all.filter((c) => !mags.includes(c))].slice(0, perStory).forEach((c) => out.push({ url: c.web!.uri!, q: s.q, site: c.web?.title ?? '' }))
    } catch (e) {
      lastStats.searchError = `${searchModel}: ${String((e as Error)?.message ?? e).slice(0, 80)}`
      break
    }
  }
  return out
}

const toBlob = (b64: string, type: string) => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/** What happened on the last magazine search, shown at the end of the issue so problems are visible. */
export interface WebStats { feeds: Record<string, number>; pages: number; opened: number; blocked: Record<string, number>; photos: number; loaded: number; searchError?: string }
export const emptyStats = (): WebStats => ({ feeds: {}, pages: 0, opened: 0, blocked: {}, photos: 0, loaded: 0 })
export let lastStats: WebStats = emptyStats()
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '?' } }
const miss = (site: string, status: number | string) => { const k = `${site} ${status || 'no answer'}`; lastStats.blocked[k] = (lastStats.blocked[k] ?? 0) + 1 }

export interface EditorialOpts {
  /** Story searches (icons, the piece, street style) for Google search and for matching titles. */
  searches: { q: number; text: string; match?: string }[]
  /** Adds a story for a feed's site (e.g. "GQ") and returns its number. */
  storyFor: (site: string) => number
  perStory?: number
}

/** Finds editorial photos through the helper script. Empty if it isn't set up or nothing loads. */
export async function editorialPhotos(key: string, model: string, o: EditorialOpts): Promise<Photo[]> {
  lastStats = emptyStats()
  const perStory = o.perStory ?? 14
  // 1. Feeds: each lists recent stories with their lead photos.
  const feeds = await fetchVia(FEEDS.map((f) => f.url), { batch: 6, text: 600000 })
  const pages: { url: string; q: number; site: string; images: string[]; title: string }[] = []
  for (const f of FEEDS) {
    const r = feeds.find((x) => x.url === f.url)
    if (!r?.text || r.status >= 400) { miss(f.site, r?.status ?? 0); continue }
    const items = pickItems(f.list ? listLinks(r.text, f.url, f.list) : parseFeed(r.text), 4, f.only)
    lastStats.feeds[f.site] = items.length
    for (const it of items) {
      const named = o.searches.find((s) => s.match && it.title.toLowerCase().includes(s.match.toLowerCase()))
      pages.push({ url: it.link, q: named?.q ?? o.storyFor(f.site), site: f.site, images: it.images, title: it.title })
    }
  }
  // 2. Google search adds pages where the key includes it.
  for (const p of await findPages(key, model, o.searches)) pages.push({ ...p, images: [], title: '' })
  lastStats.pages = pages.length
  if (!pages.length) return []
  // 3. Open each story and read its photos.
  const opened = await fetchVia(pages.map((p) => p.url), { batch: 6, text: 500000 })
  const photos: Photo[] = []
  const count = new Map<number, number>()
  const push = (q: number, ph: Omit<Photo, 'q' | 'portrait'>) => {
    if ((count.get(q) ?? 0) >= perStory || photos.some((x) => x.image === ph.image)) return
    count.set(q, (count.get(q) ?? 0) + 1)
    photos.push({ ...ph, q, portrait: true })
  }
  for (const p of pages) {
    const f = opened.find((x) => x.url === p.url)
    let title = p.title, site = p.site, page = p.url, imgs: PageImage[] = []
    if (f?.text && f.status < 400) {
      lastStats.opened++
      const info = readPage(f.text, f.url, 8)
      if (NOT_LOOKS.test(info.title) && !p.title) continue
      title = info.title || title; page = info.url; site = p.site && !/\./.test(p.site) ? p.site : info.site
      imgs = info.images
    } else miss(p.site || host(p.url), f?.status ?? 0)
    // The feed's own photos too, in case the story page wouldn't open.
    for (const u of p.images) { const full = fullFrame(u); if (!imgs.some((i) => i.image === full)) imgs.push({ image: full, original: u, alt: '' }) }
    for (const im of imgs) push(p.q, { title: [title, im.alt].filter(Boolean).join(' · ').slice(0, 160), page, credit: site || host(page), image: im.image, thumb: im.original })
  }
  lastStats.photos = photos.length
  if (!photos.length) return []
  // 4. Download the photos (uncropped first, then as the page showed them) for Gemini to look at.
  const ok = (f?: { data?: string; type?: string; status: number }) => !!f?.data && !!f.type?.startsWith('image/') && f.status < 400
  const first = new Map((await fetchVia(photos.map((p) => p.image), { batch: 6, max: 2_500_000 })).map((f) => [f.url, f]))
  const retry = photos.filter((p) => !ok(first.get(p.image)) && p.thumb !== p.image).map((p) => p.thumb)
  const second = new Map((await fetchVia(retry, { batch: 6, max: 2_500_000 })).map((f) => [f.url, f]))
  const out: Photo[] = []
  for (const p0 of photos) {
    const useFirst = ok(first.get(p0.image))
    const p = useFirst ? p0 : { ...p0, image: p0.thumb }
    const f = useFirst ? first.get(p0.image) : second.get(p0.thumb)
    if (!f || !ok(f)) continue
    const s = await shrink(toBlob(f.data!, f.type!.split(';')[0]))
    if (s) out.push({ ...p, mime: s.mime, data: s.data, portrait: !s.w || !s.h || s.h >= s.w * 0.9 })
  }
  lastStats.loaded = out.length
  return out
}
