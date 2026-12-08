// Magazine photo helper: a tiny Apps Script in Sacha's Google account that fetches
// public web pages and photos the phone isn't allowed to open itself. It only fetches;
// all the choosing lives in the app, so the script never needs changing.
import { type GoogleLink, getSettings, setSettings } from './settings'

export const FETCH_SCRIPT = `// Wardrobe COO photo helper: fetches public web pages and photos for your Magazine.
// It never reads your Google data. Only the phone that pairs with it first can use it.
// You never need to change this script: the app does all the choosing.
// To pair a new phone: run unpair() once from this editor, then connect again in the app.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function doGet(e) { return handle(e.parameter || {}); }
function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (err) {}
  return handle(p);
}

function handle(p) {
  try {
    const props = PropertiesService.getScriptProperties();
    const saved = props.getProperty('SECRET');
    if (p.action === 'pair') {
      if (!p.secret || String(p.secret).length < 32) return out({ error: 'bad_secret' });
      if (saved && saved !== p.secret) return out({ error: 'already_paired' });
      props.setProperty('SECRET', p.secret);
      return out({ ok: true });
    }
    if (!saved || p.secret !== saved) return out({ error: 'denied' });
    if (p.action === 'ping') return out({ ok: true });
    if (p.action === 'fetch') return out({ ok: true, results: fetchAll(p.urls || [], Number(p.max) || 2000000, Number(p.text) || 300000) });
    return out({ error: 'unknown_action' });
  } catch (err) {
    return out({ error: String(err) });
  }
}

function fetchAll(urls, max, textMax) {
  urls = [].concat(urls).map(String).filter(function (u) { return u.indexOf('https://') === 0 || u.indexOf('http://') === 0; }).slice(0, 30);
  const reqs = urls.map(function (u) {
    return { url: u, muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } };
  });
  let res;
  try { res = UrlFetchApp.fetchAll(reqs); } catch (e) {
    res = reqs.map(function (r) { try { return UrlFetchApp.fetch(r.url, r); } catch (x) { return null; } });
  }
  return res.map(function (r, i) {
    if (!r) return { url: urls[i], status: 0 };
    const h = r.getHeaders();
    const type = String(h['Content-Type'] || h['content-type'] || '');
    const bytes = r.getContent();
    const o = { url: urls[i], status: r.getResponseCode(), type: type };
    if (bytes.length > Math.min(max, 4000000)) { o.error = 'too_big'; return o; }
    if (type.indexOf('image/') === 0) o.data = Utilities.base64Encode(bytes);
    else o.text = r.getContentText().slice(0, Math.min(textMax, 600000));
    return o;
  });
}

function unpair() { PropertiesService.getScriptProperties().deleteProperty('SECRET'); }

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`

export interface Fetched { url: string; status: number; type?: string; text?: string; data?: string; error?: string }

const randomSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
const validScriptUrl = (u: string) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u.trim())

async function call<T>(link: GoogleLink, body: Record<string, unknown>, timeoutMs = 60000): Promise<T> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    // text/plain keeps this a "simple" request, so the browser sends it straight to Apps Script.
    const r = await fetch(link.url, { method: 'POST', body: JSON.stringify({ ...body, secret: link.secret }), signal: ctl.signal })
    if (!r.ok) throw new Error(`Photo helper error ${r.status}`)
    const j = await r.json()
    if (j.error) throw new Error(j.error)
    return j as T
  } finally { clearTimeout(t) }
}

/** Pairs this phone with the photo helper. Returns a message for the UI, empty when it worked. */
export async function connectFetcher(url: string): Promise<string> {
  url = url.trim()
  if (!validScriptUrl(url)) return 'That doesn\'t look like a web app URL. It should end in /exec.'
  if (url === getSettings().google?.url) return 'That\'s your Google Calendar script. This needs its own new project.'
  const link: GoogleLink = { url, secret: getSettings().fetcher?.secret ?? randomSecret() }
  try {
    await call(link, { action: 'pair' }, 30000)
    setSettings({ fetcher: link })
    return ''
  } catch (e) {
    const m = String((e as Error).message)
    if (m.includes('already_paired')) return 'That script is paired with another phone. In the script editor, run unpair(), then try again.'
    return 'Couldn\'t reach the script. Check that access is set to "Anyone", then try again.'
  }
}

export const disconnectFetcher = () => setSettings({ fetcher: undefined })

/** Fetches public pages or photos through the helper, a few at a time. Failures come back empty. */
/** The overnight build runs on a server, which can open pages itself without the helper script. */
export const fetchEnv: { direct?: boolean } = {}

const b64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** Opens pages and photos directly, six at a time, in the same shape the helper script returns. */
async function fetchDirect(urls: string[], opts: { max?: number; text?: number }): Promise<Fetched[]> {
  const out: Fetched[] = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(6, urls.length) }, async () => {
    while (next < urls.length) {
      const url = urls[next++]
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', Accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(30000) })
        const type = r.headers.get('content-type') ?? ''
        const buf = await r.arrayBuffer()
        if (type.startsWith('image/')) {
          out.push(buf.byteLength > (opts.max ?? 2_500_000) ? { url, status: r.status, type, error: 'too_big' } : { url, status: r.status, type, data: b64(buf) })
        } else out.push({ url, status: r.status, type, text: new TextDecoder().decode(buf).slice(0, opts.text ?? 400000) })
      } catch (e) { out.push({ url, status: 0, error: String((e as Error)?.message ?? e).slice(0, 60) }) }
    }
  }))
  return out
}

export async function fetchVia(urls: string[], opts: { batch?: number; max?: number; text?: number } = {}): Promise<Fetched[]> {
  if (fetchEnv.direct) return urls.length ? fetchDirect(urls, opts) : []
  const link = getSettings().fetcher
  if (!link || !urls.length) return []
  const size = opts.batch ?? 8
  const batches: string[][] = []
  for (let i = 0; i < urls.length; i += size) batches.push(urls.slice(i, i + size))
  const out: Fetched[] = []
  let next = 0
  await Promise.all([0, 1].map(async () => {
    while (next < batches.length) {
      const b = batches[next++]
      try {
        const r = await call<{ results: Fetched[] }>(link, { action: 'fetch', urls: b, max: opts.max, text: opts.text }, 90000)
        out.push(...(r.results ?? []))
      } catch { /* skip this batch */ }
    }
  }))
  return out
}
