// Real photos for the Magazine, found straight from the phone with no keys and no
// Google script: Wikimedia Commons and Openverse both allow browser requests.
// Every photo is openly licensed, and each look credits its photographer and links
// to the photo's own page.

export interface Photo {
  q: number          // which story found it
  title: string
  page: string       // the photo's own page (Commons or Flickr)
  credit: string     // "Photographer, CC BY-SA 2.0"
  image: string      // shown full screen
  thumb: string      // smaller copy, used to judge it and as a fallback
  portrait: boolean
  mime?: string
  data?: string      // small JPEG for Gemini, base64
}

const strip = (html: string) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
const noUtm = (u: string) => u.replace(/\?utm_[^#]*$/, '')

async function getJson(url: string, timeoutMs = 20000): Promise<any> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { signal: ctl.signal })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.json()
  } finally { clearTimeout(t) }
}

/** Wikimedia Commons file search. `sort: 'random'` gives each issue different photos. */
export async function commons(q: number, search: string, limit = 30, sort: 'random' | 'relevance' = 'random'): Promise<Photo[]> {
  const u = new URL('https://commons.wikimedia.org/w/api.php')
  Object.entries({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6',
    gsrsearch: `${search} filetype:bitmap`, gsrlimit: String(limit), gsrsort: sort,
    prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '960',
    iiextmetadatafilter: 'Artist|LicenseShortName', iiextmetadatalanguage: 'en',
  }).forEach(([k, v]) => u.searchParams.set(k, v))
  const j = await getJson(u.toString())
  const pages: any[] = Object.values(j?.query?.pages ?? {})
  return pages.flatMap((p) => {
    const ii = p.imageinfo?.[0]
    if (!ii?.thumburl || !ii.descriptionurl || (ii.width ?? 0) < 400) return []
    const meta = ii.extmetadata ?? {}
    const artist = strip(meta.Artist?.value ?? '') || 'Wikimedia Commons'
    const lic = strip(meta.LicenseShortName?.value ?? '')
    const image = noUtm(ii.thumburl)
    return [{
      q, title: String(p.title ?? '').replace(/^File:/, '').replace(/\.\w+$/, ''), page: ii.descriptionurl,
      credit: [artist.slice(0, 40), lic].filter(Boolean).join(', '), image, thumb: image, portrait: ii.height >= ii.width * 0.9,
    }]
  })
}

const LICENSES: Record<string, string> = { cc0: 'CC0', pdm: 'Public domain' }
const license = (l: string, v: string) => LICENSES[l] ?? `CC ${l.toUpperCase()}${v ? ` ${v}` : ''}`

/** Openverse (openly licensed photos from Flickr and more). Few searches allowed per hour without a key, so failures are quiet. */
export async function openverse(q: number, search: string, size = 20): Promise<Photo[]> {
  const u = new URL('https://api.openverse.org/v1/images/')
  Object.entries({ q: search, page_size: String(size), mature: 'false' }).forEach(([k, v]) => u.searchParams.set(k, v))
  try {
    const j = await getJson(u.toString())
    return (j?.results ?? []).flatMap((r: any) => {
      if (!r.url || !r.foreign_landing_url || !r.thumbnail || (r.width && r.width < 400)) return []
      const big = r.provider === 'wikimedia' && (r.filesize ?? 0) > 1_500_000
      return [{
        q, title: String(r.title ?? ''), page: r.foreign_landing_url,
        credit: [String(r.creator ?? '').slice(0, 40), license(r.license ?? '', r.license_version ?? '')].filter(Boolean).join(', '),
        image: big ? r.thumbnail : r.url, thumb: r.thumbnail, portrait: (r.height ?? 0) >= (r.width ?? 1) * 0.9,
      }]
    })
  } catch { return [] }
}

/** A small JPEG of the photo for Gemini to look at. Skips photos that won't load. */
async function small(url: string, max = 448): Promise<{ mime: string; data: string } | undefined> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 15000)
  try {
    const r = await fetch(url, { signal: ctl.signal })
    if (!r.ok) return undefined
    return await shrink(await r.blob(), max)
  } catch { return undefined } finally { clearTimeout(t) }
}

export type Shrunk = { mime: string; data: string; w?: number; h?: number }
/** Set by the overnight build, which runs on a server with no canvas. */
export const imageEnv: { shrink?: (blob: Blob, max: number) => Promise<Shrunk | undefined> } = {}

/** Shrinks a photo to a small JPEG and returns it as base64. */
export async function shrink(blob: Blob, max = 448): Promise<Shrunk | undefined> {
  if (imageEnv.shrink) return imageEnv.shrink(blob, max).catch(() => undefined)
  let w: number | undefined, h: number | undefined
  try {
    if (!blob.type.startsWith('image/') || blob.type.includes('svg')) return undefined
    if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
      const bmp = await createImageBitmap(blob)
      w = bmp.width; h = bmp.height
      if (w < 300 || h < 300) return undefined
      const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
      const c = document.createElement('canvas')
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s)
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
      blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('jpeg'))), 'image/jpeg', 0.75))
    } else if (blob.size > 400_000) return undefined
    const data = await new Promise<string>((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result).split(',')[1] ?? '')
      fr.onerror = () => rej(fr.error)
      fr.readAsDataURL(blob)
    })
    return { mime: blob.type || 'image/jpeg', data, w, h }
  } catch { return undefined }
}

/** Adds the small JPEG to each photo, a few at a time. */
export async function withThumbs(list: Photo[], parallel = 6): Promise<Photo[]> {
  const out = [...list]
  let next = 0
  await Promise.all(Array.from({ length: Math.min(parallel, out.length) }, async () => {
    while (next < out.length) {
      const i = next++
      const s = await small(out[i].thumb)
      if (s) out[i] = { ...out[i], mime: s.mime, data: s.data }
    }
  }))
  return out
}
