// Photo decoding and JPEG encoding that hold up on an iPhone. Uses an ordinary canvas, falls
// back to an <img> when createImageBitmap can't read a file, and frees memory right away:
// iOS closes a web app that holds several full-size photos at once.
export interface Pic { source: CanvasImageSource; width: number; height: number; close: () => void }

export async function decode(b: Blob): Promise<Pic> {
  try {
    const bmp = await createImageBitmap(b, { imageOrientation: 'from-image' })
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
  } catch { /* unsupported option or format: let <img> try */ }
  const url = URL.createObjectURL(b)
  const img = new Image()
  try {
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Couldn't read that photo.")); img.src = url })
  } catch (e) { URL.revokeObjectURL(url); throw e }
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => { img.src = ''; URL.revokeObjectURL(url) } }
}

/** Draws at `longSide` or smaller and encodes. `maxBytes`: lowers the quality, to 0.6 at most, until it fits. */
export async function toJpeg(pic: Pic, longSide: number, quality: number, maxBytes = Infinity): Promise<Blob> {
  const scale = Math.min(1, longSide / Math.max(pic.width, pic.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(pic.width * scale)); c.height = Math.max(1, Math.round(pic.height * scale))
  try {
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error("Couldn't prepare that photo.")
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(pic.source, 0, 0, c.width, c.height)
    for (let q = quality; ; q -= 0.05) {
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', q))
      if (!blob) throw new Error("Couldn't prepare that photo.")
      if (blob.size <= maxBytes || q <= 0.6) return blob
    }
  } finally { c.width = c.height = 0 }
}

// One photo at a time: picking twenty from the library must not decode twenty at once.
let last: Promise<unknown> = Promise.resolve()
export function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const run = last.then(job, job)
  last = run.catch(() => {})
  return run
}
