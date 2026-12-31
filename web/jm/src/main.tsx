import { render } from 'preact'
import './styles.css'
import { App, refreshDay } from './app'
import { refreshContext } from './context'
import { here } from './install'
import { takeLink, takeShelf } from './starter'
import { hydrate } from './store'
import { startUpdates } from './update'

// On an iPhone there must be no manifest: without one, the Home Screen icon opens the exact
// address it was added from, with his notes in it. Everywhere else the manifest makes it an app.
if (!here().ios) {
  const link = document.createElement('link')
  link.rel = 'manifest'
  link.href = `${import.meta.env.BASE_URL}manifest.webmanifest`
  document.head.append(link)
}

// Data is read synchronously from local storage, so the first frame already shows today's outfit.
takeLink(location.hash)
refreshDay()
render(<App />, document.getElementById('app')!)
hydrate().then(async () => {
  if (takeLink(location.hash) || (await takeShelf())) refreshContext(true)
  refreshDay()
})
// The link opened again while the app is already open.
addEventListener('hashchange', () => { if (takeLink(location.hash)) refreshContext(true) })
startUpdates()
