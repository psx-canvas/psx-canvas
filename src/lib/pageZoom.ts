/**
 * Stops trackpad pinch (and Ctrl+wheel) from zooming the whole page. The canvas still zooms: its own wheel handler
 * runs as usual, only the browser's default action is cancelled. Returns a function that removes the listeners.
 */
export function blockPageZoom(target: Window = window): () => void {
  // Chrome, Firefox and Edge report a pinch as a wheel event with `ctrlKey` set; plain scrolling is left alone.
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) e.preventDefault()
  }
  // Safari reports it as its own gesture events instead.
  const onGesture = (e: Event) => e.preventDefault()
  const options = { passive: false }
  target.addEventListener('wheel', onWheel, options)
  target.addEventListener('gesturestart', onGesture, options)
  target.addEventListener('gesturechange', onGesture, options)
  return () => {
    target.removeEventListener('wheel', onWheel)
    target.removeEventListener('gesturestart', onGesture)
    target.removeEventListener('gesturechange', onGesture)
  }
}
