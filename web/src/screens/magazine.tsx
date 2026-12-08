// Magazine: swipe left and right through this issue's looks. Heart saves a look;
// "Get this look" opens Ask to match your closet and shop the missing pieces.
import { useSettings } from '../settings'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Look, Profile } from '../model'
import { type Ready, buildState, ensureIssue, getIssue, issueTitle, onBuild, readiness, webSummary, ISSUE_DAYS } from '../magazine'
import { addDays, prettyDate } from '../dates'

interface Props {
  profile: Profile
  saved: Look[]
  onSave: (l: Look) => void
  onUnsave: (id: string) => void
  onGetLook: (l: Look) => void
  onSetup: () => void
}

function useBuild() {
  const [, force] = useState(0)
  useEffect(() => onBuild(() => force((n) => n + 1)), [])
  return buildState()
}

export function Magazine({ profile, saved, onSave, onUnsave, onGetLook, onSetup }: Props) {
  const build = useBuild()
  const [ready, setReady] = useState<Ready | 'checking'>('checking')
  const settings = useSettings()
  const [showSaved, setShowSaved] = useState(false)
  const issue = getIssue()

  useEffect(() => {
    readiness().then((r) => { setReady(r); if (r === 'ok') ensureIssue(profile) })
  }, [])

  const savedIds = new Set(saved.map((l) => l.id))
  const head = (
    <div class="mag-head row">
      <div class="grow">
        <h1 class="title">{showSaved ? 'Saved looks' : 'Magazine'}</h1>
        <div class="muted">{showSaved ? `${saved.length} saved` : issue ? issueTitle(issue) : 'Your personal style issue'}</div>
      </div>
      <button class="chip press" onClick={() => setShowSaved(!showSaved)}>{showSaved ? 'This issue' : `Saved${saved.length ? ` · ${saved.length}` : ''}`}</button>
    </div>
  )

  if (showSaved) {
    return (
      <div class="mag">
        {head}
        {saved.length
          ? <Pages looks={[...saved].reverse()} savedIds={savedIds} onSave={onSave} onUnsave={onUnsave} onGetLook={onGetLook} />
          : <div class="main"><div class="card card-pad muted">Tap ♡ on a look to keep it here.</div></div>}
      </div>
    )
  }

  if (ready !== 'ok' && ready !== 'checking' && !issue) {
    const why = 'connect Gemini'
    return (
      <div class="mag">
        {head}
        <div class="main"><div class="card card-pad stack" style={{ gap: 10 }}>
          <div>To start your magazine, {why} in Profile.</div>
          <button class="btn btn-primary btn-sm press" onClick={onSetup}>Open Profile</button>
        </div></div>
      </div>
    )
  }

  if (!issue) {
    return (
      <div class="mag">
        {head}
        <div class="main"><div class="card card-pad stack" style={{ gap: 10 }}>
          {build.building || ready === 'checking'
            ? <><div style={{ fontWeight: 600 }}>Putting together your first issue</div><div class="muted">{build.status || 'Getting ready…'} This takes a minute or two.</div></>
            : <><div>{build.error || 'Your first issue is ready to build.'}</div>
              <button class="btn btn-primary btn-sm press" onClick={() => ensureIssue(profile, true)}>{build.error ? 'Try again' : 'Build it now'}</button></>}
        </div></div>
      </div>
    )
  }

  const next = addDays(issue.built, ISSUE_DAYS)
  return (
    <div class="mag">
      {head}
      <Pages looks={issue.looks} savedIds={savedIds} onSave={onSave} onUnsave={onUnsave} onGetLook={onGetLook}
        end={
          <div class="mag-end stack">
            <div class="headline">That's the issue.</div>
            <div class="muted">{build.building ? build.status : build.error || `Next issue ${prettyDate(next)}.`}</div>
            {!build.building && ready === 'ok' && <button class="btn btn-secondary btn-sm press" onClick={() => ensureIssue(profile, true)}>New issue now</button>}
            {issue.web && <div class="muted" style={{ fontSize: 12, maxWidth: 320 }}>{webSummary(issue)}</div>}
            {!settings.fetcher && <button class="link" onClick={() => { onSetup(); setTimeout(() => document.getElementById('photo-helper')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150) }}>Get street-style and magazine photos</button>}
          </div>
        } />
    </div>
  )
}

function Pages({ looks, savedIds, onSave, onUnsave, onGetLook, end }: {
  looks: Look[]; savedIds: Set<string>; onSave: (l: Look) => void; onUnsave: (id: string) => void; onGetLook: (l: Look) => void; end?: ComponentChildren
}) {
  const [broken, setBroken] = useState<Set<string>>(new Set())
  const [at, setAt] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const shown = looks.filter((l) => !broken.has(l.id))
  const total = shown.length + (end ? 1 : 0)
  // Back to the first look only when a different issue arrives, never when a look is hearted.
  const first = looks[0]?.id ?? ''
  useEffect(() => { track.current?.scrollTo({ left: 0 }); setAt(0) }, [first])
  const onScroll = () => { const t = track.current; if (t) setAt(Math.round(t.scrollLeft / t.clientWidth)) }
  return (
    <div class="mag-body">
      <div class="mag-track" ref={track} onScroll={onScroll}>
        {shown.map((l) => (
          <LookPage key={l.id} look={l} saved={savedIds.has(l.id)} onSave={() => (savedIds.has(l.id) ? onUnsave(l.id) : onSave(l))}
            onGetLook={() => onGetLook(l)} onBroken={() => setBroken(new Set([...broken, l.id]))} />
        ))}
        {end && <div class="mag-page">{end}</div>}
      </div>
      {total > 1 && <div class="mag-count">{Math.min(at + 1, total)} / {total}</div>}
    </div>
  )
}

function LookPage({ look, saved, onSave, onGetLook, onBroken }: { look: Look; saved: boolean; onSave: () => void; onGetLook: () => void; onBroken: () => void }) {
  const [src, setSrc] = useState(look.image)
  return (
    <div class="mag-page">
      <div class="mag-frame">
        <img class="mag-blur" src={src} alt="" aria-hidden="true" referrerpolicy="no-referrer" draggable={false} />
        <img class="mag-img" src={src} alt={look.pieces.join(', ')} referrerpolicy="no-referrer" decoding="async" draggable={false}
          onError={() => { if (look.thumb && src !== look.thumb) setSrc(look.thumb); else onBroken() }} />
      </div>
      <div class="mag-over">
        <div class="mag-section">{look.section}</div>
        <div class="mag-caption">{look.caption}</div>
        <a class="mag-source" href={look.page} target="_blank" rel="noopener">Photo: {look.source} ↗</a>
        <div class="row" style={{ gap: 10, marginTop: 10 }}>
          <button class={`mag-heart press ${saved ? 'on' : ''}`} aria-label={saved ? 'Remove from saved' : 'Save look'} onClick={onSave}>{saved ? '♥' : '♡'}</button>
          <button class="btn btn-primary btn-sm press grow" onClick={onGetLook}>Get this look</button>
        </div>
      </div>
    </div>
  )
}
