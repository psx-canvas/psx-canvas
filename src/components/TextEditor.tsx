import { useEffect, useRef } from 'react'
import type { Layer } from '../lib/layers'
import { FONT_STYLES, fontStack } from '../lib/fonts'
import { lineHeightPx } from '../lib/textLayer'

interface Props {
  layer: Layer
  /** Screen position of the texture's top-left corner and the zoom. */
  view: { x: number; y: number; zoom: number }
  selectAll: boolean
  onChange: (content: string) => void
  onEnd: () => void
}

/** A textarea laid over the canvas exactly where the text layer is drawn. */
export function TextEditor({ layer, view, selectAll, onChange, onEnd }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const text = layer.text!

  // Focus after the click that started editing has fully finished, or it would steal focus back.
  useEffect(() => {
    const t = setTimeout(() => {
      ref.current?.focus()
      if (selectAll) ref.current?.select()
    }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const scale = layer.h / layer.canvas.height
  const fontStyle = FONT_STYLES.find((s) => s.id === text.fontStyle) ?? FONT_STYLES[0]
  const wraps = text.sizing !== 'auto-width'
  const px = scale * view.zoom
  return (
    <div
      className="text-editor"
      style={{
        left: view.x + layer.x * view.zoom,
        top: view.y + layer.y * view.zoom,
        width: layer.w * view.zoom,
        height: layer.h * view.zoom,
        transform: `rotate(${layer.rotation}deg)`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <textarea
        ref={ref}
        value={text.content}
        spellCheck={false}
        wrap={wraps ? 'soft' : 'off'}
        style={{
          fontFamily: fontStack(text.fontFamily),
          fontWeight: fontStyle.weight,
          fontStyle: fontStyle.italic ? 'italic' : 'normal',
          fontSize: text.fontSize * px,
          lineHeight: `${lineHeightPx(text) * px}px`,
          letterSpacing: text.letterSpacing * px,
          textAlign: text.align,
          whiteSpace: wraps ? 'pre-wrap' : 'pre',
          color: text.color,
          caretColor: text.color,
        }}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onEnd}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.blur()
        }}
      />
    </div>
  )
}
