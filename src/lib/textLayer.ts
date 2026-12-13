import { DEFAULT_FONT, cssFont, type FontStyleId } from './fonts'
import { newLayerId, type Layer } from './layers'
import { lineFitPatch, renderShape } from './shapes'

export type TextAlign = 'left' | 'center' | 'right' | 'justify'
export type TextVAlign = 'top' | 'middle' | 'bottom'
/** auto-width: box fits the text; auto-height: fixed width, wraps, height fits; fixed: fixed box, wraps, vertical align applies. */
export type TextSizing = 'auto-width' | 'auto-height' | 'fixed'

export interface TextData {
  content: string
  fontSize: number
  color: string
  /** Font name from `TEXT_FONTS`. */
  fontFamily: string
  fontStyle: FontStyleId
  /** Extra space between characters, px. */
  letterSpacing: number
  /** Line height in px; null = automatic (1.2 × size). */
  lineHeight: number | null
  /** Extra space between paragraphs (lines separated by Enter), px. */
  paragraphSpacing: number
  align: TextAlign
  verticalAlign: TextVAlign
  sizing: TextSizing
}

export const TEXT_AUTO_LINE_HEIGHT = 1.2
const DEFAULT_FONT_SIZE = 16
const DEFAULT_COLOR = '#000000'

/** What callers must give `renderText`; everything else falls back to defaults. */
export type TextInput = Pick<TextData, 'content' | 'fontSize' | 'color'> & Partial<TextData>

export const DEFAULT_TEXT: TextData = {
  content: '',
  fontSize: DEFAULT_FONT_SIZE,
  color: DEFAULT_COLOR,
  fontFamily: DEFAULT_FONT,
  fontStyle: 'regular',
  letterSpacing: 0,
  lineHeight: null,
  paragraphSpacing: 0,
  align: 'left',
  verticalAlign: 'top',
  sizing: 'auto-width',
}

/** Line height in px for the given text settings. */
export const lineHeightPx = (t: Pick<TextData, 'fontSize' | 'lineHeight'>) =>
  t.lineHeight ?? Math.ceil(t.fontSize * TEXT_AUTO_LINE_HEIGHT)

interface Line {
  text: string
  width: number
  /** Stretch to the full width (justify): not the last line of a paragraph. */
  stretch: boolean
  /** Starts a new paragraph (gets paragraph spacing above it, except the very first). */
  paraStart: boolean
}

/** Splits content into lines, wrapping at `maxWidth` (px) when given. */
function layoutLines(content: string, maxWidth: number | null, measure: (s: string) => number): Line[] {
  const out: Line[] = []
  content.split('\n').forEach((para) => {
    if (maxWidth === null) {
      out.push({ text: para, width: measure(para), stretch: false, paraStart: true })
      return
    }
    const first = out.length
    let cur = ''
    const flush = () => {
      out.push({ text: cur, width: measure(cur), stretch: true, paraStart: out.length === first })
      cur = ''
    }
    // Words keep their trailing spaces so spacing survives; overlong words are broken by character.
    for (const word of para.match(/\S+\s*|\s+/g) ?? ['']) {
      if (cur && measure((cur + word).trimEnd()) > maxWidth) flush()
      if (!cur && measure(word.trimEnd()) > maxWidth) {
        for (const ch of word) {
          if (cur && measure(cur + ch) > maxWidth) flush()
          cur += ch
        }
      } else cur += word
    }
    flush()
    out[out.length - 1].stretch = false
    out.slice(first).forEach((l) => (l.text = l.text.trimEnd(), l.width = measure(l.text)))
  })
  return out
}

/**
 * Rasterises text into a canvas. In `auto-width` the canvas fits the text; otherwise it is `box.w` wide
 * (and `box.h` tall when `fixed`, else as tall as the wrapped text).
 */
export function renderText(input: TextInput, box?: { w: number; h: number }): HTMLCanvasElement {
  const t: TextData = { ...DEFAULT_TEXT, ...input }
  const { fontSize, letterSpacing } = t
  const lineH = lineHeightPx(t)
  const font = cssFont(t.fontStyle, fontSize, t.fontFamily)
  const measureCtx = document.createElement('canvas').getContext('2d')!
  measureCtx.font = font
  const measure = (s: string) => measureCtx.measureText(s).width + letterSpacing * [...s].length

  const wrapW = t.sizing === 'auto-width' || !box ? null : Math.max(1, box.w)
  const lines = layoutLines(t.content, wrapW, measure)
  const textW = Math.max(...lines.map((l) => l.width))
  const textH = lines.length * lineH + t.paragraphSpacing * lines.filter((l, i) => i > 0 && l.paraStart).length

  const canvas = document.createElement('canvas')
  if (wrapW === null) {
    // A little slack keeps the caret visible at the end of the longest line (and gives empty text a size).
    canvas.width = Math.max(Math.ceil(fontSize * 0.6), Math.ceil(textW) + 2)
    canvas.height = textH
  } else {
    canvas.width = Math.round(wrapW)
    canvas.height = t.sizing === 'fixed' ? Math.max(1, Math.round(box!.h)) : Math.max(lineH, textH)
  }
  const innerW = wrapW ?? textW
  const ctx = canvas.getContext('2d')!
  ctx.font = font
  ctx.fillStyle = t.color
  ctx.textBaseline = 'top'

  let y = t.sizing === 'fixed' ? (t.verticalAlign === 'middle' ? (canvas.height - textH) / 2 : t.verticalAlign === 'bottom' ? canvas.height - textH : 0) : 0
  lines.forEach((l, i) => {
    if (i > 0 && l.paraStart) y += t.paragraphSpacing
    const spaces = l.text.split(' ').length - 1
    const extra = t.align === 'justify' && l.stretch && spaces > 0 ? (innerW - l.width) / spaces : 0
    const x = t.align === 'center' ? (innerW - l.width) / 2 : t.align === 'right' ? innerW - l.width : 0
    drawLine(ctx, l.text, x, y + (lineH - fontSize) / 2, letterSpacing, Math.max(0, extra))
    y += lineH
  })
  return canvas
}

function drawLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, extra: number) {
  if (spacing === 0 && extra === 0) {
    ctx.fillText(text, x, y)
    return
  }
  for (const ch of text) {
    ctx.fillText(ch, x, y)
    x += ctx.measureText(ch).width + spacing + (ch === ' ' ? extra : 0)
  }
}

export function makeTextLayer(x: number, y: number): Layer {
  const text: TextData = { ...DEFAULT_TEXT }
  const canvas = renderText(text)
  return {
    id: newLayerId(),
    name: 'Text',
    kind: 'text',
    visible: true,
    locked: false,
    opacity: 1,
    canvas,
    x,
    y,
    w: canvas.width,
    h: canvas.height,
    rotation: 0,
    flipX: false,
    flipY: false,
    text,
  }
}

/**
 * Re-renders a text layer from `text`. The layer's w/h is the text *box*; the text itself is never scaled.
 * auto-width: the box fits the text. auto-height: width is kept, height fits. fixed: the box is kept (text is clipped).
 */
function relayout(l: Layer, text: TextData): Layer {
  if (text.sizing === 'auto-width') {
    const canvas = renderText(text)
    return { ...l, text, canvas, w: canvas.width, h: canvas.height }
  }
  const canvas = renderText(text, { w: l.w, h: l.h })
  return { ...l, text, canvas, w: canvas.width, h: canvas.height }
}

/** Whether two versions of a layer's text have the same content and settings. */
export const sameText = (a: TextData | undefined, b: TextData) =>
  !!a && (Object.keys(b) as (keyof TextData)[]).every((k) => a[k] === b[k])

/** Returns the layer with new text content, re-laid out in its box. */
export function withText(l: Layer, content: string): Layer {
  return l.text ? relayout(l, { ...l.text, content }) : l
}

/** Returns the layer with some text settings changed and the bitmap re-rendered. */
export function withTextProps(l: Layer, patch: Partial<TextData>): Layer {
  return l.text ? relayout(l, { ...l.text, ...patch }) : l
}

/**
 * Applies a generic layer patch. Resizing a text layer resizes its box, never the text: the text re-flows
 * (wrapping sooner in a narrow box, clipped in a tiny one). Resizing only the width switches auto-width to
 * auto-height; changing the height makes the box fixed.
 */
export function patchLayer(l: Layer, patch: Partial<Layer>): Layer {
  let next = { ...l, ...patch }
  if (patch.shape && next.shape?.kind === 'line' && patch.w === undefined && patch.h === undefined) {
    // Thicker strokes / arrowheads need a thicker box.
    const fit = lineFitPatch(l, next.shape)
    next = { ...next, ...fit }
  }
  // Shapes are vector: their bitmap is redrawn whenever the box or the shape settings change.
  if (next.shape && !patch.canvas && (patch.shape || next.w !== l.w || next.h !== l.h)) {
    return { ...next, canvas: renderShape(next.shape, next.w, next.h) }
  }
  if (!next.text || patch.text) return next // not text, or already laid out by the caller
  if (next.w === l.w && next.h === l.h) return next
  let sizing = next.text.sizing
  if (next.h !== l.h) sizing = 'fixed'
  else if (sizing === 'auto-width') sizing = 'auto-height'
  return relayout(next, { ...next.text, sizing })
}
