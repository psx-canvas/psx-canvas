/**
 * PNG data URLs of layer bitmaps, so each one is encoded only once. Code that paints into an existing bitmap
 * (see `strokeLayer`) must call `forgetPng` for it, or saves would keep the old pixels.
 */
const cache = new WeakMap<HTMLCanvasElement, string>()

export function encodePng(canvas: HTMLCanvasElement): string {
  let url = cache.get(canvas)
  if (url === undefined) {
    url = canvas.toDataURL('image/png')
    cache.set(canvas, url)
  }
  return url
}

export const forgetPng = (canvas: HTMLCanvasElement) => {
  cache.delete(canvas)
}
