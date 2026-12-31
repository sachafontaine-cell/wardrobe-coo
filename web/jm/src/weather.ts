// Forecast from Open-Meteo (free, no key) for the Profile location (set by the owner).
import type { LayerNeed, WeatherBand } from './picker'


export interface Weather {
  date: string
  high: number
  low: number
  morningLow: number
  rain: number
  fetchedAt: number
}

export interface WeatherView { band: WeatherBand; layer: LayerNeed; rainy: boolean; cold: boolean; summary: string }

interface OpenMeteo { hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: (number | null)[] } }

/** Yesterday to tomorrow: covers today on this phone even while travelling in another time zone. */
export const weatherUrl = (lat: number, lon: number) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
  '&hourly=temperature_2m,precipitation_probability&timezone=auto&past_days=1&forecast_days=2'

export async function fetchWeather(date: string, lat: number, lon: number): Promise<Weather> {
  const r = await fetch(weatherUrl(lat, lon))
  if (!r.ok) throw new Error('weather ' + r.status)
  return parseWeather((await r.json()) as OpenMeteo, date)
}

export function parseWeather(j: OpenMeteo, date: string): Weather {
  const h = j.hourly
  const rows = h.time.map((t, i) => ({ hour: Number(t.slice(11, 13)), day: t.slice(0, 10), temp: h.temperature_2m[i], rain: h.precipitation_probability[i] ?? 0 }))
    .filter((r) => r.day === date)
  const day = rows.filter((r) => r.hour >= 7 && r.hour <= 21)
  if (!day.length) throw new Error('no forecast for ' + date)
  const morning = day.filter((r) => r.hour <= 10)
  return {
    date,
    high: Math.max(...day.map((r) => r.temp)),
    low: Math.min(...day.map((r) => r.temp)),
    morningLow: Math.min(...morning.map((r) => r.temp)),
    rain: Math.max(...day.map((r) => r.rain)),
    fetchedAt: Date.now(),
  }
}

/** Spec table: day high sets top weight, shorts, and layer. */
export function viewWeather(w: Weather): WeatherView {
  const high = Math.round(w.high)
  const band: WeatherBand = high >= 24 ? 'HOT' : high >= 20 ? 'WARM' : high >= 16 ? 'MILD' : 'COOL'
  const layer: LayerNeed = band === 'HOT' ? 'NONE' : band === 'WARM' ? (w.morningLow < 17 ? 'LIGHT' : 'NONE') : band === 'MILD' ? 'LIGHT' : 'WARM'
  const parts = [`${Math.round(w.low)}→${high}°C`, `${Math.round(w.rain)}% ${high <= 1 ? 'snow' : 'rain'}`]
  return { band, layer, rainy: w.rain >= 40, cold: high < 5, summary: parts.join(' · ') }
}

/** Average daily high over the last 30 days, for the twice-yearly season note. */
export async function pastAverageHigh(lat: number, lon: number): Promise<number> {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max&past_days=30&forecast_days=1&timezone=auto`)
  if (!r.ok) throw new Error('weather ' + r.status)
  const j = (await r.json()) as { daily: { temperature_2m_max: (number | null)[] } }
  const xs = j.daily.temperature_2m_max.slice(0, 30).filter((x): x is number => typeof x === 'number')
  if (!xs.length) throw new Error('no history')
  return xs.reduce((a, b) => a + b, 0) / xs.length
}

export function seasonNote(avgHigh: number): string {
  const a = Math.round(avgHigh)
  if (avgHigh < 18) return `It's been cool (average high ${a}°C). Bring midweight layers and pants forward.`
  if (avgHigh >= 25) return `It's been hot (average high ${a}°C). Put heavyweight pieces away for now.`
  return `Steady weather (average high ${a}°C). No changes needed.`
}

/** Place name to coordinates (Open-Meteo geocoding). */
export async function geocode(name: string): Promise<{ name: string; lat: number; lon: number; country?: string } | undefined> {
  const q = name.split(',')[0].trim()
  if (!q) return undefined
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`)
  if (!r.ok) return undefined
  const j = (await r.json()) as { results?: { name: string; latitude: number; longitude: number; admin1?: string; country_code?: string }[] }
  const hint = name.split(',')[1]?.trim().toLowerCase()
  const hit = j.results?.find((x) => !hint || (x.admin1 ?? '').toLowerCase().startsWith(hint) || (x.country_code ?? '').toLowerCase() === hint || abbr(x.admin1) === hint) ?? j.results?.[0]
  return hit ? { name: [hit.name, hit.admin1].filter(Boolean).join(', '), lat: hit.latitude, lon: hit.longitude, country: hit.country_code } : undefined
}

const STATES: Record<string, string> = { california: 'ca', 'new york': 'ny', texas: 'tx', florida: 'fl', washington: 'wa', oregon: 'or', arizona: 'az', nevada: 'nv', massachusetts: 'ma', illinois: 'il', colorado: 'co', ontario: 'on', 'british columbia': 'bc', quebec: 'qc' }
const abbr = (s?: string) => (s ? STATES[s.toLowerCase()] : undefined)
