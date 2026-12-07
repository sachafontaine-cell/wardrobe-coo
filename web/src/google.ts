// Google Calendar + Drive backup through a small Apps Script that runs in Sacha's own
// Google account. The app pairs with it once using a random secret.
import { type GoogleLink, getSettings, setSettings } from './settings'

/** Bump when the script gains actions; the app asks you to update an older copy. */
export const SCRIPT_VERSION = 2

export const APPS_SCRIPT = `// Wardrobe COO helper v2: reads your Google Calendar, saves closet backups to Drive,
// and finds photos for your Magazine.
// It runs as you. Only the phone that pairs with it first can call it.
// To pair a new phone: run unpair() once from this editor, then connect again in the app.
const FOLDER = 'Wardrobe COO backups';
const KEEP = 5;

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
      return out({ ok: true, email: Session.getEffectiveUser().getEmail() });
    }
    if (!saved || p.secret !== saved) return out({ error: 'denied' });
    if (p.action === 'ping') return out({ ok: true, email: Session.getEffectiveUser().getEmail() });
    if (p.action === 'events') return out({ ok: true, events: events(p.start, p.end) });
    if (p.action === 'backup') return out(backup(p.name, p.content));
    if (p.action === 'version') return out({ ok: true, version: 2 });
    if (p.action === 'images') return out(images(p.queries || [], p.braveKey, p.count || 6));
    if (p.action === 'previews') return out(previews(p.urls || []));
    return out({ error: 'unknown_action' });
  } catch (err) {
    return out({ error: String(err) });
  }
}

function events(startIso, endIso) {
  const start = new Date(startIso), end = new Date(endIso);
  const list = [];
  CalendarApp.getAllCalendars().forEach(function (cal) {
    const id = cal.getId();
    if (cal.isHidden() || !cal.isSelected() || /#holiday|#contacts|#weather|addressbook/.test(id)) return;
    cal.getEvents(start, end).forEach(function (ev) {
      try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (x) {}
      const text = [ev.getLocation(), ev.getDescription()].join(' ');
      list.push({
        title: ev.getTitle(),
        start: ev.getStartTime().toISOString(),
        end: ev.getEndTime().toISOString(),
        allDay: ev.isAllDayEvent(),
        location: ev.getLocation() || '',
        guests: ev.getGuestList().length,
        video: /meet\\.google\\.com|zoom\\.us|teams\\.microsoft|webex/i.test(text),
      });
    });
  });
  return list;
}

function backup(name, content) {
  if (!content) return { error: 'empty' };
  const it = DriveApp.getFoldersByName(FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
  folder.createFile(name || 'wardrobe-backup.json', content, 'application/json');
  const files = [];
  const fi = folder.getFiles();
  while (fi.hasNext()) files.push(fi.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(KEEP).forEach(function (f) { f.setTrashed(true); });
  return { ok: true };
}

// Magazine: image search through Brave (your own free key), with small thumbnails so
// Gemini can check each photo against your style. Nothing is stored.
function images(queries, key, count) {
  if (!key) return { error: 'no_key' };
  const reqs = queries.slice(0, 8).map(function (q) {
    return {
      url: 'https://api.search.brave.com/res/v1/images/search?safesearch=strict&count=' + count + '&q=' + encodeURIComponent(q),
      headers: { 'X-Subscription-Token': key, 'Accept': 'application/json' }, muteHttpExceptions: true,
    };
  });
  const found = [];
  let status = 0;
  UrlFetchApp.fetchAll(reqs).forEach(function (r, i) {
    if (r.getResponseCode() !== 200) { status = r.getResponseCode(); return; }
    const j = JSON.parse(r.getContentText());
    (j.results || []).slice(0, count).forEach(function (x) {
      if (!x.thumbnail || !x.thumbnail.src || !x.url) return;
      found.push({ q: i, title: x.title || '', page: x.url, source: x.source || '', image: (x.properties && x.properties.url) || x.thumbnail.src, thumb: x.thumbnail.src });
    });
  });
  if (!found.length && status) return { error: status === 401 || status === 403 || status === 422 ? 'bad_key' : 'brave_' + status };
  thumbs(found);
  return { ok: true, images: found };
}

// Without a Brave key: the preview photo each article page names for itself.
function previews(urls) {
  const reqs = urls.slice(0, 24).map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: true }; });
  const found = [];
  UrlFetchApp.fetchAll(reqs).forEach(function (r, i) {
    if (r.getResponseCode() !== 200) return;
    const html = r.getContentText().slice(0, 300000);
    const img = meta(html, 'og:image') || meta(html, 'twitter:image');
    if (!img || img.indexOf('http') !== 0) return;
    const page = meta(html, 'og:url') || urls[i];
    found.push({ q: i, title: meta(html, 'og:title') || '', page: page, source: page.split('/')[2] || '', image: img, thumb: img });
  });
  thumbs(found);
  return { ok: true, images: found };
}

function meta(html, name) {
  const tags = html.match(/<meta[^>]+>/gi) || [];
  for (var i = 0; i < tags.length; i++) {
    const t = tags[i];
    if (t.indexOf('"' + name + '"') < 0 && t.indexOf("'" + name + "'") < 0) continue;
    const m = t.match(/content=["']([^"']+)["']/i);
    if (m) return m[1].replace(/&amp;/g, '&');
  }
  return '';
}

function thumbs(list) {
  const rs = UrlFetchApp.fetchAll(list.map(function (x) { return { url: x.thumb, muteHttpExceptions: true }; }));
  rs.forEach(function (r, i) {
    const b = r.getBlob();
    if (r.getResponseCode() === 200 && b.getBytes().length < 400000 && /^image\//.test(b.getContentType())) {
      list[i].mime = b.getContentType();
      list[i].data = Utilities.base64Encode(b.getBytes());
    }
  });
}

function unpair() { PropertiesService.getScriptProperties().deleteProperty('SECRET'); }

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`

export interface CalEvent { title: string; start: string; end: string; allDay: boolean; location: string; guests: number; video: boolean }

const randomSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')

export const validScriptUrl = (u: string) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u.trim())

async function call<T>(link: GoogleLink, params: Record<string, string>, content?: string, body?: Record<string, unknown>): Promise<T> {
  const r = content !== undefined || body
    ? await fetch(link.url, { method: 'POST', body: JSON.stringify({ ...params, ...body, secret: link.secret, ...(content !== undefined ? { content } : {}) }) })
    : await fetch(`${link.url}?${new URLSearchParams({ ...params, secret: link.secret })}`)
  if (!r.ok) throw new Error(`Google script error ${r.status}`)
  const j = await r.json()
  if (j.error) throw new Error(j.error)
  return j as T
}

/** Pairs this phone with the user's script. Returns a message for the UI. */
export async function connectGoogle(url: string): Promise<string> {
  url = url.trim()
  if (!validScriptUrl(url)) return 'That doesn\'t look like a web app URL. It should end in /exec.'
  const link: GoogleLink = { url, secret: getSettings().google?.secret ?? randomSecret() }
  try {
    const r = await call<{ email: string }>(link, { action: 'pair' })
    setSettings({ google: { ...link, email: r.email } })
    return ''
  } catch (e) {
    const m = String((e as Error).message)
    if (m.includes('already_paired')) return 'That script is paired with another phone. In the script editor, run unpair(), then try again.'
    return 'Couldn\'t reach the script. Check that access is set to "Anyone", then try again.'
  }
}

export const disconnectGoogle = () => setSettings({ google: undefined })

export async function fetchEvents(date: string): Promise<CalEvent[]> {
  const link = getSettings().google
  if (!link) return []
  const start = new Date(`${date}T00:00:00`)
  const end = new Date(start.getTime() + 86400000)
  const r = await call<{ events: CalEvent[] }>(link, { action: 'events', start: start.toISOString(), end: end.toISOString() })
  return r.events ?? []
}

export async function uploadBackup(name: string, content: string): Promise<void> {
  const link = getSettings().google
  if (!link) throw new Error('not connected')
  await call(link, { action: 'backup', name }, content)
}

export interface FoundImage { q: number; title: string; page: string; source: string; image: string; thumb: string; mime?: string; data?: string }

/** Which helper version your script runs: 1 for scripts made before the Magazine. */
export async function scriptVersion(): Promise<number> {
  const link = getSettings().google
  if (!link) return 0
  try { return (await call<{ version: number }>(link, { action: 'version' })).version ?? 1 } catch (e) {
    if (String((e as Error).message).includes('unknown_action')) return 1
    throw e
  }
}

/** Brave image search through your script. Throws 'no_key' or 'bad_key' for the UI. */
export async function searchImages(queries: string[], braveKey: string, count = 6): Promise<FoundImage[]> {
  const link = getSettings().google
  if (!link) throw new Error('not connected')
  const r = await call<{ images: FoundImage[] }>(link, { action: 'images' }, undefined, { queries, braveKey, count })
  return r.images ?? []
}

/** Preview photos of article pages, through your script. */
export async function pagePreviews(urls: string[]): Promise<FoundImage[]> {
  const link = getSettings().google
  if (!link) throw new Error('not connected')
  const r = await call<{ images: FoundImage[] }>(link, { action: 'previews' }, undefined, { urls })
  return r.images ?? []
}
