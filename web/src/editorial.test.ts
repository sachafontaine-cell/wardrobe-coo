import { describe, expect, it } from 'vitest'
import { galleryImages, isMagazine, readPage } from './editorial'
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
      'https://media.gq.com/photos/1/master/w_1200,c_limit/w_1600.jpg',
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
  it('finds full-size gallery photos kept in the page data', () => {
    const data = `<script>{"a":"https:\\u002F\\u002Fmedia.gq.com\\u002Fphotos\\u002F65ab12\\u002F3:4\\u002Fw_320,c_limit\\u002Fstreet.jpg",
      "b":"https://media.gq.com/photos/65ab12/3:4/w_1280%2Cc_limit/street.jpg","c":"https://media.gq.com/photos/77cd34/master/w_200/small.jpg",
      "d":"https:\\/\\/hips.hearstapps.com\\/hmg-prod\\/images\\/look-1.jpg?crop=1xw:0.5xh;center,top&resize=640:*","e":"https://media.gq.com/photos/1/logo.svg"}</script>`
    expect(galleryImages(data)).toEqual([
      'https://media.gq.com/photos/65ab12/master/w_1200,c_limit/street.jpg',
      'https://hips.hearstapps.com/hmg-prod/images/look-1.jpg?resize=1000:*',
    ])
  })
  it('knows GQ and Esquire', () => {
    expect(isMagazine('www.gq.com')).toBe(true)
    expect(isMagazine('esquire.com')).toBe(true)
    expect(isMagazine('people.com')).toBe(false)
  })
  it('ships a helper script that is valid JavaScript', () => {
    expect(() => new Function(FETCH_SCRIPT)).not.toThrow()
    expect(FETCH_SCRIPT).toContain("p.action === 'fetch'")
  })
})

describe('style feeds', () => {
  it('reads RSS items with their photos', async () => {
    const { parseFeed, pickItems } = await import('./editorial')
    const xml = `<rss><channel><item><title><![CDATA[How to Wear Linen Trousers &amp; Look Sharp]]></title><link>https://www.gq.com/story/linen</link><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate><media:content url="https://media.gq.com/photos/abc/master/w_320/linen.jpg" medium="image"/></item>
<item><title>The Best Red Carpet Looks of the Week</title><link>https://www.gq.com/story/rc</link></item>
<item><title>Ryan Gosling's Off-Duty Uniform</title><link>https://www.gq.com/story/gosling</link><description>&lt;img src="https://media.gq.com/photos/def/master/w_640/g.jpg"&gt;</description></item>
<item><title>Our Favorite Watches</title><link>https://www.gq.com/story/watches</link></item></channel></rss>`
    const items = parseFeed(xml)
    expect(items).toHaveLength(4)
    expect(items[0].title).toBe('How to Wear Linen Trousers & Look Sharp')
    expect(items[0].images).toEqual(['https://media.gq.com/photos/abc/master/w_320/linen.jpg'])
    expect(items[2].images).toEqual(['https://media.gq.com/photos/def/master/w_640/g.jpg'])
    expect(pickItems(items, 5).map((i) => i.link)).toEqual(['https://www.gq.com/story/linen', 'https://www.gq.com/story/gosling'])
  })
  it('reads Atom entries and filters by section', async () => {
    const { parseFeed, pickItems } = await import('./editorial')
    const xml = `<feed><entry><title>Street style from Pitti</title><link href="https://www.esquire.com/uk/style/a1/pitti/"/></entry><entry><title>Street style at the match</title><link href="https://www.esquire.com/uk/sport/a2/"/></entry></feed>`
    expect(pickItems(parseFeed(xml), 5, /\/style\//).map((i) => i.link)).toEqual(['https://www.esquire.com/uk/style/a1/pitti/'])
  })
})

describe('Mr Porter Journal', () => {
  it('lists fashion stories from the section page', async () => {
    const { listLinks, pickItems } = await import('./editorial')
    const html = `<a href="/en-us/journal/fashion/party-season-outfits-25116544">x</a><a href="/en-us/journal/fashion/party-season-outfits-25116544">y</a>
<script>{"u":"/en-us/journal/fashion/white-jeans-in-winter-25778046"}</script><a href="/en-us/journal/fashion/staff-picks-holiday-gifts-25774982">g</a><a href="/en-us/journal/watches/x-25000000">w</a>`
    const items = listLinks(html, 'https://www.mrporter.com/en-us/journal/fashion', /\/en-[a-z]{2}\/journal\/fashion\/[a-z0-9-]+-\d{6,}/g)
    expect(items.map((i) => i.link)).toEqual([
      'https://www.mrporter.com/en-us/journal/fashion/party-season-outfits-25116544',
      'https://www.mrporter.com/en-us/journal/fashion/white-jeans-in-winter-25778046',
      'https://www.mrporter.com/en-us/journal/fashion/staff-picks-holiday-gifts-25774982',
    ])
    expect(items[0].title).toBe('party season outfits')
    expect(pickItems(items, 5).map((i) => i.title)).toEqual(['party season outfits', 'white jeans in winter'])
  })
  it('asks for large Journal photos from the page data', async () => {
    const { galleryImages } = await import('./editorial')
    const html = `{"img":"/content/images/cms/ycm/resource/blob/25116600/abc123/look-1-data.jpg/w400_q80.jpg"} <img src="https://www.mrporter.com/content/images/cms/ycm/resource/blob/25116600/abc123/look-1-data.jpg/w1000_q80.jpg">`
    expect(galleryImages(html, 'https://www.mrporter.com/en-us/journal/fashion/a-25116544')).toEqual(['https://www.mrporter.com/content/images/cms/ycm/resource/blob/25116600/abc123/look-1-data.jpg/w1200_q80.jpg'])
  })
})

