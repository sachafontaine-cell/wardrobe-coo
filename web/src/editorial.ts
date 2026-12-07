// Editorial photos for the Magazine: Gemini's Google search finds recent street-style
// and magazine pages, the photo helper script opens them, and the app picks out the
// outfit photos. Each look links back to the page it came from.
import { generate, withModels } from './gemini'
import { fetchVia } from './fetcher'
import { type Photo, shrink } from './photos'

export interface PageImage { image: string; alt: string }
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

const absolute = (u: string, base: string) => {
  try { const x = new URL(u, base); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : '' } catch { return '' }
}

/** Reads a page's title, real address and its larger photos (share image first). */
export function readPage(html: string, fetchedUrl: string, maxImages = 6): PageInfo {
  const canonical = meta(html, 'og:url') || attr(html.match(/<link\b[^>]*rel=["']?canonical[^>]*>/i)?.[0] ?? '', 'href')
  const url = absolute(canonical, fetchedUrl) || fetchedUrl
  const title = decode(meta(html, 'og:title') || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '').trim()
  let site = meta(html, 'og:site_name')
  try { site ||= new URL(url).hostname.replace(/^www\./, '') } catch { /* keep empty */ }
  const images: PageImage[] = []
  const seen = new Set<string>()
  const add = (raw: string, alt: string) => {
    const u = absolute(raw, url)
    const key = u.replace(/[?#].*$/, '')
    if (!u || SKIP.test(u) || seen.has(key)) return
    seen.add(key)
    images.push({ image: u, alt })
  }
  const og = meta(html, 'og:image') || meta(html, 'twitter:image')
  if (og) add(og, title)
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
  return { url, title, site, images: images.slice(0, maxImages) }
}

/** Gemini searches Google for pages showing each story's look; returns page links by story. */
export async function findPages(key: string, model: string, searches: { q: number; text: string }[], perStory = 4): Promise<{ url: string; q: number }[]> {
  const out: { url: string; q: number }[] = []
  for (const s of searches) {
    const body = {
      contents: [{ role: 'user', parts: [{ text: `Find ${perStory} recent web pages with real photos (street style, magazine features or galleries) of this men's look: ${s.text}. Prefer GQ, Esquire, Mr Porter, Vogue, Who What Wear, and street-style photographers. List their titles.` }] }],
      tools: [{ google_search: {} }],
    }
    try {
      const j = await withModels(key, model, (m) => generate(key, m, body, { timeoutMs: 60000 }))
      const chunks: { web?: { uri?: string } }[] = j?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []
      chunks.map((c) => c.web?.uri).filter(Boolean).slice(0, perStory).forEach((url) => out.push({ url: url!, q: s.q }))
    } catch { /* skip this story */ }
  }
  return out
}

const toBlob = (b64: string, type: string) => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/** Finds editorial photos for the stories through the helper script. Empty if it isn't set up or nothing loads. */
export async function editorialPhotos(key: string, model: string, searches: { q: number; text: string }[], perStory = 8): Promise<Photo[]> {
  const pages = await findPages(key, model, searches)
  if (!pages.length) return []
  const fetched = await fetchVia(pages.map((p) => p.url), { batch: 6, text: 400000 })
  const photos: Photo[] = []
  const count = new Map<number, number>()
  fetched.forEach((f) => {
    const q = pages.find((p) => p.url === f.url)?.q
    if (q === undefined || !f.text || f.status >= 400) return
    const info = readPage(f.text, f.url)
    for (const im of info.images) {
      if ((count.get(q) ?? 0) >= perStory) break
      count.set(q, (count.get(q) ?? 0) + 1)
      photos.push({ q, title: [info.title, im.alt].filter(Boolean).join(' · ').slice(0, 160), page: info.url, credit: info.site, image: im.image, thumb: im.image, portrait: true })
    }
  })
  if (!photos.length) return []
  const imgs = await fetchVia(photos.map((p) => p.image), { batch: 6, max: 2_500_000 })
  const byUrl = new Map(imgs.map((f) => [f.url, f]))
  const out: Photo[] = []
  for (const p of photos) {
    const f = byUrl.get(p.image)
    if (!f?.data || !f.type?.startsWith('image/')) continue
    const s = await shrink(toBlob(f.data, f.type.split(';')[0]))
    if (s) out.push({ ...p, mime: s.mime, data: s.data, portrait: !s.w || !s.h || s.h >= s.w * 0.9 })
  }
  return out
}
