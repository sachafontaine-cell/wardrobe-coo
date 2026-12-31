import { render } from 'preact'
import './styles.css'
import { App, refreshDay } from './app'
import { Install, here } from './install'
import { hydrate } from './store'
import { startUpdates } from './update'

const root = document.getElementById('app')!
const at = here()
if (at.ios && !at.standalone) {
  render(<Install safari={at.safari} />, root)
} else {
  // Data is read synchronously from local storage, so the first frame already shows today's outfit.
  refreshDay()
  render(<App />, root)
  hydrate().then(() => refreshDay())
  startUpdates()
}
