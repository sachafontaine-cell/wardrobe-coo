// On-phone photo processing: orientation, resize, compress, thumbnail. The whole frame
// is kept (no square crop), so what you saw in the camera is what gets saved.
// Re-encoding through a canvas drops all metadata, including GPS location.
import { decode, oneAtATime, toJpeg } from './canvas'

const FULL = 1280
const THUMB = 400
const MAX_BYTES = 350 * 1024

export interface Processed { full: Blob; thumb: Blob }

export const processPhoto = (file: Blob): Promise<Processed> => oneAtATime(async () => {
  const pic = await decode(file)
  try {
    return { full: await toJpeg(pic, FULL, 0.8, MAX_BYTES), thumb: await toJpeg(pic, THUMB, 0.8) }
  } finally { pic.close() }
})

/** Care label: keep the whole frame so text isn't cut, longest side 1280. */
export const processLabel = (file: Blob): Promise<Blob> => oneAtATime(async () => {
  const pic = await decode(file)
  try { return await toJpeg(pic, 1280, 0.85) } finally { pic.close() }
})
