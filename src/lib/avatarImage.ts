/** The file dialog lists every picture. What the browser cannot open is reported after the choice. */
export const AVATAR_ACCEPT = 'image/*'

const MAX_INPUT_BYTES = 30 * 1024 * 1024
const SIDE = 256
const PICTURE_EXT = /\.(png|jpe?g|jfif|pjpeg|pjp|webp|gif|bmp|avif|apng|ico)$/i
const UNREADABLE = 'The browser could not open that picture. Choose a JPG or PNG (HEIC photos from an iPhone are not supported)'

/**
 * Turns a chosen picture into a small square JPEG data URL (about 15-40 KB) so it can be stored with the
 * rest of the user's settings. The picture is centre-cropped, so nothing is stretched.
 */
export async function fileToAvatar(file: File): Promise<string> {
  // Some systems report no type for a perfectly good picture, so the file name is used as a fallback.
  const looksLikePicture = file.type ? file.type.startsWith('image/') : PICTURE_EXT.test(file.name)
  // SVG is left out on purpose: it can carry scripts.
  if (!looksLikePicture || file.type === 'image/svg+xml' || /\.svgz?$/i.test(file.name)) throw new Error('Choose a picture file, such as a PNG, JPG, WebP or GIF')
  if (file.size === 0) throw new Error('That file is empty')
  if (file.size > MAX_INPUT_BYTES) throw new Error('That picture is larger than 30 MB. Choose a smaller one')

  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error(UNREADABLE))
      el.src = url
    })
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (!w || !h) throw new Error(UNREADABLE)

    const crop = Math.min(w, h)
    const canvas = document.createElement('canvas')
    canvas.width = SIDE
    canvas.height = SIDE
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Your browser cannot prepare this picture')
    ctx.fillStyle = '#ffffff' // transparent PNGs would turn black as JPEG
    ctx.fillRect(0, 0, SIDE, SIDE)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (w - crop) / 2, (h - crop) / 2, crop, crop, 0, 0, SIDE, SIDE)
    const data = canvas.toDataURL('image/jpeg', 0.86)
    if (!data.startsWith('data:image/jpeg;base64,')) throw new Error('Your browser could not prepare this picture')
    return data
  } finally {
    URL.revokeObjectURL(url)
  }
}
