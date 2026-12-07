import { describe, expect, it } from 'vitest'
import { readPage } from './editorial'
import { FETCH_SCRIPT } from './fetcher'

const html = `<html><head><title>Fallback</title>
<meta property="og:title" content="Ryan Gosling&#39;s off-duty style">
<meta property="og:site_name" content="GQ">
<meta property="og:url" content="https://www.gq.com/story/gosling">
<meta property="og:image" content="https://media.gq.com/photos/1/master/w_1600.jpg">
</head><body>
<img src="/logo.svg" alt="GQ">
<img src="https://media.gq.com/photos/1/master/w_1600.jpg?x=1" alt="dup">
<img srcset="/p/2-400.jpg 400w, /p/2-1200.jpg 1200w" src="/p/2-400.jpg" alt="Gosling in a suede jacket">
<img src="https://cdn.x.com/thumb.jpg" width="120" alt="tiny">
<img data-src="https://cdn.x.com/look3.webp" alt="Look three">
<img src="data:image/gif;base64,R0lGOD">
</body></html>`

describe('editorial pages', () => {
  it('reads title, real address, site and the larger photos', () => {
    const p = readPage(html, 'https://redirect.example/abc')
    expect(p).toMatchObject({ url: 'https://www.gq.com/story/gosling', title: "Ryan Gosling's off-duty style", site: 'GQ' })
    expect(p.images.map((i) => i.image)).toEqual([
      'https://media.gq.com/photos/1/master/w_1600.jpg',
      'https://www.gq.com/p/2-1200.jpg',
      'https://cdn.x.com/look3.webp',
    ])
    expect(p.images[1].alt).toBe('Gosling in a suede jacket')
  })
  it('falls back to the fetched address and its host', () => {
    const p = readPage('<title>Hi</title><img src="a.jpg">', 'https://www.example.com/x/')
    expect(p).toMatchObject({ url: 'https://www.example.com/x/', title: 'Hi', site: 'example.com' })
    expect(p.images[0].image).toBe('https://www.example.com/x/a.jpg')
  })
  it('ships a helper script that is valid JavaScript', () => {
    expect(() => new Function(FETCH_SCRIPT)).not.toThrow()
    expect(FETCH_SCRIPT).toContain("p.action === 'fetch'")
  })
})
