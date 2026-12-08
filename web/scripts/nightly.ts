// Builds tonight's Magazine issue on GitHub (about 2am Pacific) and writes it beside the
// app as dist/magazine.json, so it's ready when Sacha opens the app. Runs with his Gemini
// key from the repository secret GEMINI_API_KEY. Without the key, or if the build fails,
// it keeps the last published issue so the Magazine is never empty.
// Usage: tsx scripts/nightly.ts [--carry]   (--carry: just keep the published issue)
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { buildIssue, type Issue } from '../src/magazine'
import { defaultProfile } from '../src/model'
import { pickModel } from '../src/gemini'
import { fetchEnv } from '../src/fetcher'
import { imageEnv } from '../src/photos'
import { webSummary } from '../src/magazine'

const LIVE = 'https://sachafontaine-cell.github.io/wardrobe-coo/magazine.json'
const OUT = 'dist/magazine.json'

async function published(): Promise<Issue | null> {
  try {
    // The query skips GitHub's 10-minute cache, so a push right after a nightly run keeps the new issue.
    const r = await fetch(`${LIVE}?t=${Date.now()}`, { cache: 'no-store' })
    return r.ok ? (await r.json()) as Issue : null
  } catch { return null }
}

const list = (i: Issue) => i.looks.forEach((l, k) => console.log(`${k + 1}. ${l.source} | ${l.section} | ${l.caption}`))

const keep = (prev: Issue | null, why: string) => {
  console.log(why)
  if (prev) { writeFileSync(OUT, JSON.stringify(prev)); console.log(`Kept issue ${prev.n} from ${prev.at ?? prev.built}.`); list(prev) }
}

async function main() {
  const prev = await published()
  const key = process.env.GEMINI_API_KEY?.trim()
  if (process.argv.includes('--carry')) return keep(prev, 'Not a nightly run.')
  if (!key) return keep(prev, 'No GEMINI_API_KEY secret yet, so no new issue tonight.')
  fetchEnv.direct = true
  imageEnv.shrink = async (blob, max) => {
    const img = sharp(Buffer.from(await blob.arrayBuffer()))
    const m = await img.metadata()
    if (!m.width || !m.height || m.width < 300 || m.height < 300) return undefined
    const out = await img.rotate().resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer()
    return { mime: 'image/jpeg', data: out.toString('base64'), w: m.width, h: m.height }
  }
  try {
    const model = await pickModel(key)
    const issue = await buildIssue(defaultProfile(), { geminiKey: key, model, helper: true, prev, save: false, nightly: true, onStatus: (s) => console.log(s) })
    writeFileSync(OUT, JSON.stringify(issue))
    console.log(`Issue ${issue.n}: ${issue.looks.length} looks. ${webSummary(issue)}`)
    list(issue)
  } catch (e) {
    keep(prev, `Couldn't build tonight's issue: ${String((e as Error)?.message ?? e)}`)
  }
}

main()
