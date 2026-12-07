// Editorial photos for the Magazine: Gemini's Google search finds recent street-style
// and magazine pages, the photo helper script opens them, and the app picks out the
// outfit photos. Each look links back to the page it came from.
import { generate, withModels } from './gemini'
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
const SKIP = /\.(svg|gif)(\?|$)|logo|icon|avatar|sprite|placeholder|blank|spacer|pixel|badge|banner|\/ads?\//i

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

const CDN = /https?:(?:\\?\/){2}(?:media\.gq\.com|media\.gq-magazine\.co\.uk|hips\.hearstapps\.com|cache\.mrporter\.com)[^"'\s<>)\\]*(?:(?:\\u002F|\\\/)[^"'\s<>)\\]*)*/gi

/** Full-size gallery photos that GQ, Esquire and Mr Porter keep in the page's data, not in <img> tags. */
export function galleryImages(html: string): string[] {
  const best = new Map<string, { url: string; w: number }>()
  for (const raw of html.match(CDN) ?? []) {
    const u = raw.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&')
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
    } else key = u.replace(/\?.*$/, '')
    const prev = best.get(key)
    if (!prev || w > prev.w) best.set(key, { url, w })
  }
  return [...best.values()].filter((b) => !b.w || b.w >= 500).map((b) => fullFrame(b.url))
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
  for (const g of galleryImages(html)) {
    if (images.length >= maxImages) break
    add(g, '')
  }
  // The share image last: it's often a wide crop that cuts off the legs.
  const og = meta(html, 'og:image') || meta(html, 'twitter:image')
  if (og && images.length < maxImages) add(og, title)
  return { url, title, site, images: images.slice(0, maxImages) }
}

/** Gemini searches Google for pages showing each story's look; returns page links by story. */
/** The magazines Sacha wants his looks from. */
export const MAGAZINES = ['gq.com', 'gq-magazine.co.uk', 'esquire.com', 'esquire.co.uk', 'mrporter.com']
export const isMagazine = (site: string) => MAGAZINES.some((d) => site.toLowerCase().replace(/^www\./, '').endsWith(d))

/** Gemini searches Google for GQ and Esquire pages showing each story's look; returns page links by story. */
export async function findPages(key: string, model: string, searches: { q: number; text: string }[], perStory = 4): Promise<{ url: string; q: number; site: string; magazine: boolean }[]> {
  const out: { url: string; q: number; site: string; magazine: boolean }[] = []
  for (const s of searches) {
    const body = {
      contents: [{ role: 'user', parts: [{ text: `Search GQ (gq.com) and Esquire (esquire.com), and Mr Porter's Journal if needed, for ${perStory + 2} recent pages with full-length photos of men's outfits: ${s.text}. Prefer street style galleries, fashion editorials and "how to wear" stories. Avoid red carpet, premieres and award shows. List their titles.` }] }],
      tools: [{ google_search: {} }],
    }
    try {
      const j = await withModels(key, model, (m) => generate(key, m, body, { timeoutMs: 60000 }))
      const chunks: { web?: { uri?: string; title?: string } }[] = j?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []
      const all = chunks.filter((c) => c.web?.uri)
      const mags = all.filter((c) => isMagazine(c.web?.title ?? ''))
      ;[...mags, ...all.filter((c) => !mags.includes(c))].slice(0, perStory + 1).forEach((c) => out.push({ url: c.web!.uri!, q: s.q, site: c.web?.title ?? '', magazine: isMagazine(c.web?.title ?? '') }))
    } catch (e) { lastStats.searchError ||= String((e as Error)?.message ?? e).slice(0, 100) }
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
export interface WebStats { pages: number; magazinePages: number; opened: number; blocked: Record<string, number>; photos: number; loaded: number; searchError?: string }
export const emptyStats = (): WebStats => ({ pages: 0, magazinePages: 0, opened: 0, blocked: {}, photos: 0, loaded: 0 })
export let lastStats: WebStats = emptyStats()
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '?' } }

/** Finds editorial photos for the stories through the helper script. Empty if it isn't set up or nothing loads. */
export async function editorialPhotos(key: string, model: string, searches: { q: number; text: string }[], perStory = 12): Promise<Photo[]> {
  lastStats = emptyStats()
  const pages = await findPages(key, model, searches)
  lastStats.pages = pages.length
  lastStats.magazinePages = pages.filter((p) => p.magazine).length
  if (!pages.length) return []
  const fetched = await fetchVia(pages.map((p) => p.url), { batch: 6, text: 400000 })
  const photos: Photo[] = []
  const count = new Map<number, number>()
  fetched.forEach((f) => {
    const q = pages.find((p) => p.url === f.url)?.q
    if (q === undefined) return
    if (!f.text || f.status >= 400) {
      const site = pages.find((p) => p.url === f.url)?.site || host(f.url)
      const k = `${site} ${f.status || 'no answer'}`
      lastStats.blocked[k] = (lastStats.blocked[k] ?? 0) + 1
      return
    }
    lastStats.opened++
    const info = readPage(f.text, f.url)
    if (/red[- ]carpet|premiere|award|oscars|golden globes|met gala/i.test(info.title)) return
    for (const im of info.images) {
      if ((count.get(q) ?? 0) >= perStory) break
      count.set(q, (count.get(q) ?? 0) + 1)
      photos.push({ q, title: [info.title, im.alt].filter(Boolean).join(' · ').slice(0, 160), page: info.url, credit: info.site, image: im.image, thumb: im.original, portrait: true })
    }
  })
  lastStats.photos = photos.length
  if (!photos.length) return []
  const ok = (f?: { data?: string; type?: string; status: number }) => !!f?.data && !!f.type?.startsWith('image/') && f.status < 400
  const first = new Map((await fetchVia(photos.map((p) => p.image), { batch: 6, max: 2_500_000 })).map((f) => [f.url, f]))
  // If the uncropped version doesn't load, use the photo as the page showed it.
  const retry = photos.filter((p) => !ok(first.get(p.image)) && p.thumb !== p.image).map((p) => p.thumb)
  const second = new Map((await fetchVia(retry, { batch: 6, max: 2_500_000 })).map((f) => [f.url, f]))
  const out: Photo[] = []
  for (const p0 of photos) {
    const p = ok(first.get(p0.image)) ? p0 : { ...p0, image: p0.thumb }
    const f = ok(first.get(p0.image)) ? first.get(p0.image) : second.get(p0.thumb)
    if (!f || !ok(f)) continue
    const s = await shrink(toBlob(f.data!, f.type!.split(';')[0]))
    if (s) out.push({ ...p, mime: s.mime, data: s.data, portrait: !s.w || !s.h || s.h >= s.w * 0.9 })
  }
  lastStats.loaded = out.length
  return out
}
