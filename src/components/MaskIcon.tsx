/** A monochrome icon from `public/` (an SVG used as a mask, so it takes the text colour in light and dark themes). */
export function MaskIcon({ src, flip, width = 28, height = 12 }: { src: string; flip?: boolean; width?: number; height?: number }) {
  const url = `url(${import.meta.env.BASE_URL}${src})`
  return (
    <span
      className="mask-icon"
      aria-hidden="true"
      style={{ width, height, WebkitMaskImage: url, maskImage: url, transform: flip ? 'scaleX(-1)' : undefined }}
    />
  )
}
