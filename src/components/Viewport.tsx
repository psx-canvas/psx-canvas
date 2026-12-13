import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { brushFootprint } from '../lib/drawing'
import { cropBox, drawLayer, effectSnapshot, type EffectSnapshot, isLine, overlapsCanvas, shownContains, shownIntersectsRect, paintOrder, lineEndpoints, lineEnds, lineExtent, layersExtent, resizeLayer, type Layer } from '../lib/layers'
import { scaleLayerInBox, selectedGroups } from '../lib/groupResize'
import { axisPoint, axisPosition, moveStop, setEndPoints, toBoxFraction } from '../lib/gradient'
import type { Project } from '../lib/project'
import { resizeProject, type ProjectResize } from '../lib/projectResize'
import { snapMove, snapPoint, snapResize, type SnapGap, type SnapGuide } from '../lib/snapping'
import { isSelectable, type SelectMode } from '../lib/selection'
import { clickBox, constrainLineEnd, lineBox, makeShapeData, shapeBox, type ShapeKind } from '../lib/shapes'
import { CropOverlay } from './CropOverlay'
import { SkewOverlay } from './SkewOverlay'
import { DistortOverlay } from './DistortOverlay'
import { FULL_QUAD, type Quad } from '../lib/distort'
import { effectRect, type SkewAngles } from '../lib/skew'
import { withSkew, type CropRect, type Effect } from '../lib/effects'
import { smoothPreview } from '../lib/previewScaling'
import { RULER_SIZE, Rulers } from './Rulers'
import { ShapeIcon } from './ShapeIcon'
import { TextEditor } from './TextEditor'

const MIN_ZOOM = 0.05
const MAX_ZOOM = 64
/** Pointer travel (px) before a press on empty space becomes a selection rectangle. */
const MARQUEE_THRESHOLD = 3
/** How close (screen px) a dragged layer must get to a snap line to latch onto it. */
const SNAP_DISTANCE = 6
/** How close (screen px) the pointer must be to a line to hit it. */
const PICK_TOLERANCE_PX = 4

interface View {
  zoom: number
  x: number // screen-space position of the canvas' top-left corner
  y: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Resize handles as (hx, hy) directions: corners and edge midpoints. */
const HANDLES: [number, number][] = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
]

/** Layers only show corner handles; their edges resize via the invisible edge hit areas. */
const CORNER_HANDLES: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]]

const EDGES: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]]

/** CSS resize cursor matching a handle's on-screen direction (accounts for layer rotation). */
function handleCursor(hx: number, hy: number, rotation: number) {
  const deg = (Math.atan2(hy, hx) * 180) / Math.PI + rotation
  const idx = ((Math.round(deg / 45) % 4) + 4) % 4
  return ['ew', 'nwse', 'ns', 'nesw'][idx]
}

/** A line is only grabbed by its two ends: the box corners it runs between. */
const lineHandles = (l: Layer): [number, number][] =>
  lineEnds(l.w, l.h, lineExtent(l.shape)).map((p) => [
    (p.x <= 0 ? -1 : p.x >= l.w ? 1 : 0) * (l.flipX ? -1 : 1),
    (p.y <= 0 ? -1 : p.y >= l.h ? 1 : 0) * (l.flipY ? -1 : 1),
  ])

/** The resize handles (and invisible edge hit areas) inside a selection box. */
function ResizeHandles({ rotation, handles, edges, onDown }: {
  rotation: number
  handles: [number, number][]
  edges: boolean
  onDown: (e: React.PointerEvent, hx: number, hy: number, index: number) => void
}) {
  return (
    <>
      {edges && EDGES.map(([hx, hy]) => (
        <div
          key={`edge${hx},${hy}`}
          className={hx === 0 ? 'edge-hit horizontal' : 'edge-hit vertical'}
          style={{
            [hy === -1 ? 'top' : hy === 1 ? 'bottom' : hx === -1 ? 'left' : 'right']: 0,
            cursor: `${handleCursor(hx, hy, rotation)}-resize`,
          }}
          onPointerDown={(e) => onDown(e, hx, hy, -1)}
        />
      ))}
      {handles.map(([hx, hy], i) => (
        <div
          key={`${hx},${hy}`}
          className="handle"
          style={{
            left: `${(hx + 1) * 50}%`,
            top: `${(hy + 1) * 50}%`,
            cursor: `${handleCursor(hx, hy, rotation)}-resize`,
          }}
          onPointerDown={(e) => onDown(e, hx, hy, i)}
        />
      ))}
    </>
  )
}

/** Pixel grid only appears once texels are large enough to be useful. */
const GRID_MIN_ZOOM = 6

interface Props {
  project: Project
  /** Temporarily hide the selection outline (e.g. while a border effect is being edited, so it can be judged). */
  hideOutline?: boolean
  /** Show the selected shape's gradient axis and handles (while its colour picker is open). */
  showGradient?: boolean
  selectedIds: number[]
  keepProportions: boolean
  /** True when editing was started by double-click (select all) rather than by placing new text. */
  selectAllOnEdit: boolean
  /** Layer whose text is being edited inline, if any. */
  editingId: number | null
  /** Text insert mode: the next click places a new text layer. */
  textTool: boolean
  onPlaceText: (x: number, y: number) => void
  /** Shape insert mode: the shape being drawn; a press starts a new layer of that kind. */
  shapeTool?: ShapeKind | null
  /** Creates the (initially tiny) shape layer at a texture point and returns its id; the drag then sizes it via `onDragLayer`. */
  onShapeStart?: (kind: ShapeKind, x: number, y: number) => number
  /** Pencil mode: a press starts a stroke at a texture pixel, moves extend it; the stroke ends through `onDragEnd(true)`. */
  pencilTool?: boolean
  /** Return `false` when nothing was started (e.g. erasing with no drawing selected). `quickErase` = right button. */
  onPencilStart?: (x: number, y: number, quickErase?: boolean, shift?: boolean) => void | boolean
  /** The eraser tool is active (an outline of its size follows the cursor). */
  eraserTool?: boolean
  /** Side in texture px of what the eraser (or the right-button quick erase) clears. */
  eraseSize?: number
  onPencilMove?: (x: number, y: number, shift?: boolean) => void
  /** Bucket tool: a press fills at a texture pixel. */
  bucketTool?: boolean
  onBucketFill?: (x: number, y: number) => void
  /** Floating UI (the toolbox) shown over the workspace, inside the rulers. */
  toolbox?: ReactNode
  onEditText: (id: number) => void
  onTextChange: (id: number, content: string) => void
  onTextEnd: () => void
  onSelect: (ids: number[], mode: SelectMode) => void
  /** Called when a click drills from a whole selected group into one of its layers, so the group can be shown open. */
  onExpandGroup?: (groupId: number) => void
  /** Click on the project name above the canvas. */
  onSelectProject?: () => void
  /** The project is selected: its outline and resize handles show. */
  projectSelected?: boolean
  /** Keep proportions for canvas resizing (Shift inverts it while dragging). */
  keepProjectProportions?: boolean
  /** Live canvas resize while dragging a project handle (bracketed by onDragStart/onDragEnd). */
  onResizeProject?: (r: ProjectResize) => void
  /** Right-click: the layer under the pointer (null on empty canvas) and the texture point clicked. */
  onContextMenu?: (clientX: number, clientY: number, layerId: number | null, at: { x: number; y: number } | null) => void
  onDragStart: () => void
  onDragLayer: (id: number, patch: Partial<Layer>) => void
  onDragEnd: (moved: boolean) => void
  /** Crop mode: the layer being cropped is drawn in full with `rect` (fractions of its box) marked as the kept part. */
  cropEdit?: { id: number; rect: CropRect } | null
  onCropChange?: (rect: CropRect) => void
  /** A press outside the crop area: leave crop mode keeping the crop. */
  onCropEnd?: () => void
  /** Skew mode: the layer being skewed is drawn sheared by these angles (nothing is written until it is applied). */
  skewEdit?: ({ id: number } & SkewAngles) | null
  onSkewChange?: (skew: SkewAngles) => void
  /** Leaves skew mode, applying the skew (`true`) or dropping it. */
  onSkewEnd?: (apply: boolean) => void
  /** Distort mode: the layer is drawn without its distort, with these corners to drag on top. */
  distortEdit?: { id: number; points: Quad } | null
  onDistortChange?: (points: Quad) => void
  /** Leaves distort mode, applying the corners (`true`) or dropping them. */
  onDistortEnd?: (apply: boolean) => void
  showRulers: boolean
  showGrid: boolean
  /** Average texels in the preview when zoomed out, instead of showing the raw nearest-neighbour look. */
  smoothZoomedOut?: boolean
  theme: string
}

/** A layer as it is drawn right now: whole while cropping or distorting it, sheared while skewing it. */
const shownLayer = (l: Layer, cropId: number | undefined, skew: ({ id: number } & SkewAngles) | null, distortId?: number): Layer => {
  if (cropId === l.id) return without(l, 'crop', ['skew', 'distort'])
  if (distortId === l.id) return without(l, 'distort', ['crop', 'skew'])
  return skew?.id === l.id ? without({ ...l, effects: withSkew(l.effects, skew) }, null, ['distort'], 'skew') : l
}

/**
 * The layer with the effects being edited (`own`) left out, and also those of the `later` types that come after the
 * edited one (`after`), since they would move the picture the handles are drawn on.
 */
const without = (l: Layer, own: Effect['type'] | null, later: Effect['type'][], after = own): Layer => {
  const at = l.effects?.findIndex((e) => e.type === after) ?? -1
  return at < 0 ? l : { ...l, effects: l.effects!.filter((e, i) => e.type !== own && !(i > at && later.includes(e.type))) }
}

/**
 * The selected layer's gradient axis: a handle at each end (drag to move the gradient across the layer) and one per
 * intermediate colour (drag along the axis). Drawn over the layer, turned and flipped with it.
 */
function GradientHandles({ layer, view, toTexture, onDragStart, onDragLayer, onDragEnd }: {
  layer: Layer
  view: View
  toTexture: (clientX: number, clientY: number) => { tx: number; ty: number } | null
  onDragStart: () => void
  onDragLayer: (id: number, patch: Partial<Layer>) => void
  onDragEnd: (moved: boolean) => void
}) {
  const g = layer.shape!.gradient!
  const drag = useRef<{ index: number; moved: boolean; gradient: typeof g } | null>(null)
  const latest = useRef(g)
  useEffect(() => {
    latest.current = g
  })
  const fx = (x: number) => (layer.flipX ? 1 - x : x) * 100
  const fy = (y: number) => (layer.flipY ? 1 - y : y) * 100
  const last = g.stops.length - 1
  const update = (e: React.PointerEvent, index: number) => {
    const t = toTexture(e.clientX, e.clientY)
    const d = drag.current
    if (!t || !d) return
    const p = toBoxFraction(layer, t.tx, t.ty)
    let next = d.gradient
    const first = axisPoint(next, next.stops[0].pos)
    const lastPt = axisPoint(next, next.stops[last].pos)
    // The outermost handles move across the layer (turning the axis); the others slide along it.
    if (index === 0) next = setEndPoints(next, p, lastPt)
    else if (index === last) next = setEndPoints(next, first, p)
    else next = moveStop(next, index, axisPosition(next, p.x, p.y))
    if (next === d.gradient) return
    d.gradient = next
    d.moved = true
    onDragLayer(layer.id, { shape: { ...layer.shape!, gradient: next } })
  }
  const end = () => {
    const d = drag.current
    drag.current = null
    if (d) onDragEnd(d.moved)
  }
  return (
    <div
      className="gradient-overlay"
      style={{
        left: view.x + layer.x * view.zoom,
        top: view.y + layer.y * view.zoom,
        width: layer.w * view.zoom,
        height: layer.h * view.zoom,
        transform: `rotate(${layer.rotation}deg)`,
      }}
    >
      <svg className="grad-axis" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <line x1={fx(g.start.x)} y1={fy(g.start.y)} x2={fx(g.end.x)} y2={fy(g.end.y)} />
      </svg>
      {g.stops.map((s, i) => {
        const p = axisPoint(g, s.pos)
        return (
          <div
            key={i}
            className={i === 0 || i === last ? 'grad-handle' : 'grad-handle mid'}
            data-testid={`gradient-handle-${i}`}
            style={{ left: `${fx(p.x)}%`, top: `${fy(p.y)}%`, background: s.color, pointerEvents: 'auto' }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.stopPropagation()
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { index: i, moved: false, gradient: latest.current }
              onDragStart()
            }}
            onPointerMove={(e) => {
              if (!drag.current) return
              e.stopPropagation()
              update(e, i)
            }}
            onPointerUp={end}
            onPointerCancel={end}
          />
        )
      })}
    </div>
  )
}

export function Viewport({ project, hideOutline, showGradient = false, selectedIds, keepProportions, editingId, textTool, onPlaceText, shapeTool = null, onShapeStart, pencilTool = false, eraserTool = false, eraseSize = 1, bucketTool = false, onBucketFill, onPencilStart, onPencilMove, toolbox, onEditText, onTextChange, onTextEnd, selectAllOnEdit, onSelect, onExpandGroup, onSelectProject, projectSelected, keepProjectProportions = true, onResizeProject, onContextMenu, onDragStart, onDragLayer, onDragEnd, cropEdit = null, onCropChange, onCropEnd, skewEdit = null, onSkewChange, onSkewEnd, distortEdit = null, onDistortChange, onDistortEnd, showRulers, showGrid, smoothZoomedOut = true, theme }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 })
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [hoverId, setHoverId] = useState<number | null>(null)
  const [panning, setPanning] = useState(false)
  const outsideRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const spaceDown = useRef(false)
  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  })
  const anim = useRef(0)
  const layerDrag = useRef<{
    id: number
    start: Layer
    /** Everything that moves with a body drag: the whole selection when the grabbed layer is part of it. */
    group: Layer[]
    /** A plain click (no drag) on a layer inside a multi-selection narrows the selection to it. */
    collapse: boolean
    px: number
    py: number
    moved: boolean
    /** Resize handle direction; absent when moving. */
    handle?: { hx: number; hy: number }
    /** Line being reshaped: which end (index into `lineEndpoints`) follows the pointer; the other stays put. */
    lineEnd?: number
    /** `start` is the box around a selected group: resizing it scales every layer in `group`. */
    groupBox?: boolean
  } | null>(null)
  const projectDrag = useRef<{ hx: number; hy: number; px: number; py: number; w: number; h: number; vx: number; vy: number; moved: boolean } | null>(null)
  const drag = useRef<{ px: number; py: number; vx: number; vy: number } | null>(null)
  // A shape being drawn out by dragging (texture coordinates of the press).
  // A pencil stroke in progress.
  const pencilDrag = useRef(false)
  // Right button held with a drawing tool: quick erase.
  const [quickErase, setQuickErase] = useState(false)
  const [eraserBox, setEraserBox] = useState<{ x: number; y: number; s: number } | null>(null)
  const shapeDrag = useRef<{ id: number; kind: ShapeKind; ax: number; ay: number; moved: boolean } | null>(null)
  // Pointer position (relative to the viewport) for the insert-mode cursor hint.
  const [toolPos, setToolPos] = useState<{ x: number; y: number } | null>(null)
  // While a layer is resized by its handles its effects aren't recomputed per frame: the pre-resize result is stretched instead.
  const [resizeSnaps, setResizeSnaps] = useState<Map<number, EffectSnapshot | null> | null>(null)
  // Selection rectangle, in client coordinates; it only becomes visible once the pointer has travelled a few pixels.
  const marqueeRef = useRef<{ sx: number; sy: number; cx: number; cy: number; shift: boolean; moved: boolean } | null>(null)
  // `ox`/`oy` is the viewport's page offset and `hits` the layers the rectangle currently touches (both captured in handlers).
  const [marquee, setMarquee] = useState<{ sx: number; sy: number; cx: number; cy: number; ox: number; oy: number; hits: Layer[] } | null>(null)

  // Snap guides shown while a layer is being dragged (texture coordinates).
  const [guides, setGuides] = useState<SnapGuide[]>([])
  const [gaps, setGaps] = useState<SnapGap[]>([])

  const cancelAnim = useCallback(() => cancelAnimationFrame(anim.current), [])

  const fit = useCallback(() => {
    cancelAnim()
    const el = wrapRef.current
    if (!el) return
    const pad = 48
    const zoom = clamp(
      Math.min((el.clientWidth - pad) / project.width, (el.clientHeight - pad) / project.height),
      MIN_ZOOM,
      MAX_ZOOM,
    )
    // Prefer integer zoom levels >= 1 so texels stay crisp.
    const z = zoom >= 1 ? Math.floor(zoom) : zoom
    setView({
      zoom: z,
      x: (el.clientWidth - project.width * z) / 2,
      y: (el.clientHeight - project.height * z) / 2,
    })
  }, [project.width, project.height, cancelAnim])

  // Composite layers (listed top-to-bottom, so paint in reverse) onto the texture canvas.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, project.width, project.height)
    ctx.imageSmoothingEnabled = false
    if (project.background.enabled) {
      ctx.fillStyle = project.background.color
      ctx.fillRect(0, 0, project.width, project.height)
    }
    for (const l of paintOrder(project.layers, cropEdit?.id ?? skewEdit?.id ?? distortEdit?.id)) {
      if (l.visible && l.id !== editingId) drawLayer(ctx, shownLayer(l, cropEdit?.id, skewEdit, distortEdit?.id), resizeSnaps?.get(l.id))
    }
  }, [project.id, project.width, project.height, project.layers, project.background, editingId, resizeSnaps, cropEdit?.id, skewEdit, distortEdit?.id])

  // Layers lying completely outside the texture (e.g. reference images) are drawn on the workspace around it.
  // Once any part overlaps the texture they are drawn only inside it (above), so the outside part stays hidden.
  useEffect(() => {
    const ctx = outsideRef.current?.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    ctx.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y)
    // This canvas is sized in CSS px, so it shrinks layers below 100% whatever the screen density.
    ctx.imageSmoothingEnabled = smoothZoomedOut && smoothPreview(view.zoom)
    ctx.imageSmoothingQuality = 'high'
    for (const l of paintOrder(project.layers, cropEdit?.id ?? skewEdit?.id ?? distortEdit?.id)) {
      if (!l.visible || l.id === editingId || overlapsCanvas(l, project.width, project.height)) continue
      drawLayer(ctx, shownLayer(l, cropEdit?.id, skewEdit, distortEdit?.id), resizeSnaps?.get(l.id))
    }
  }, [project.width, project.height, project.layers, editingId, resizeSnaps, view, size, cropEdit?.id, skewEdit, distortEdit?.id, smoothZoomedOut])

  // Track the viewport size so the rulers can match it.
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Fit whenever a new project is created.
  // (not when the size changes: resizing the canvas must not move the view)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(fit, [project.id])

  // Zoom around a screen point (relative to the viewport element).
  const zoomAt = useCallback((factor: number, sx: number, sy: number) => {
    cancelAnim()
    setView((v) => {
      const zoom = clamp(v.zoom * factor, MIN_ZOOM, MAX_ZOOM)
      const k = zoom / v.zoom
      return { zoom, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k }
    })
  }, [cancelAnim])

  const zoomCenter = useCallback(
    (factor: number) => {
      const el = wrapRef.current
      if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2)
    },
    [zoomAt],
  )

  const setZoom100 = useCallback(() => {
    const el = wrapRef.current
    if (!el) return
    cancelAnim()
    setView((v) => {
      const cx = el.clientWidth / 2
      const cy = el.clientHeight / 2
      const k = 1 / v.zoom
      return { zoom: 1, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
    })
  }, [cancelAnim])

  // Wheel must be a non-passive native listener to preventDefault.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      // Normalise line/page deltas; pinch gestures arrive as ctrl+wheel with small deltas.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      const speed = e.ctrlKey ? 0.01 : 0.0015
      zoomAt(Math.exp(-e.deltaY * unit * speed), e.clientX - rect.left, e.clientY - rect.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  // Smoothly pan/zoom so the selected layer fills the viewport (with padding).
  const selectedLayers = project.layers.filter((l) => selectedIds.includes(l.id))
  const selectedIdsKey = selectedLayers.map((l) => l.id).join(',')
  const focusSelected = useCallback(() => {
    const el = wrapRef.current
    if (!el || !selectedLayers.length) return
    cancelAnim()
    const pad = 48
    const ext = layersExtent(selectedLayers)
    const lw = Math.max(1, ext.w)
    const lh = Math.max(1, ext.h)
    const from = viewRef.current
    const z1 = clamp(
      Math.min((el.clientWidth - pad * 2) / lw, (el.clientHeight - pad * 2) / lh),
      MIN_ZOOM,
      MAX_ZOOM,
    )
    const w = el.clientWidth
    const h = el.clientHeight
    // Interpolate the texture-space centre and log-zoom so the motion feels even.
    const c0 = { x: (w / 2 - from.x) / from.zoom, y: (h / 2 - from.y) / from.zoom }
    const c1 = { x: ext.cx, y: ext.cy }
    const start = performance.now()
    const DURATION = 280
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION)
      const e = 1 - Math.pow(1 - t, 3)
      const zoom = from.zoom * Math.pow(z1 / from.zoom, e)
      const cx = c0.x + (c1.x - c0.x) * e
      const cy = c0.y + (c1.y - c0.y) * e
      setView({ zoom, x: w / 2 - cx * zoom, y: h / 2 - cy * zoom })
      if (t < 1) anim.current = requestAnimationFrame(step)
    }
    anim.current = requestAnimationFrame(step)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIdsKey, project.layers, cancelAnim])

  useEffect(() => () => cancelAnim(), [cancelAnim])

  useEffect(() => {
    const isTyping = (e: KeyboardEvent) =>
      e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return
      if (e.code === 'Space') {
        spaceDown.current = true
        e.preventDefault()
      } else if (e.key === '=' || e.key === '+') zoomCenter(1.25)
      else if (e.key === '-') zoomCenter(0.8)
      else if (e.key === '0') fit()
      else if (e.key === '/') {
        e.preventDefault()
        focusSelected()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown.current = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [fit, zoomCenter, setZoom100, focusSelected])

  /** Puts the eraser outline on the pixel-aligned square the eraser would clear at a screen point. */
  const placeEraserBox = (clientX: number, clientY: number) => {
    const c = canvasRef.current?.getBoundingClientRect()
    const w = wrapRef.current?.getBoundingClientRect()
    if (!c || !w || c.width <= 0) return
    const b = brushFootprint(Math.floor(((clientX - c.left) / c.width) * project.width), Math.floor(((clientY - c.top) / c.height) * project.height), eraseSize)
    const k = c.width / project.width
    setEraserBox({ x: c.left - w.left + b.x * k, y: c.top - w.top + b.y * k, s: b.w * k })
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || (e.button === 0 && spaceDown.current)) {
      e.preventDefault()
      cancelAnim()
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { px: e.clientX, py: e.clientY, vx: view.x, vy: view.y }
      setPanning(true)
    } else if (skewEdit && e.button === 0) {
      // Skew mode: a press anywhere outside the handles (they handle their own) applies the skew.
      onSkewEnd?.(true)
    } else if (distortEdit && e.button === 0) {
      onDistortEnd?.(true)
    } else if (cropEdit && e.button === 0) {
      // Crop mode: a press anywhere outside the crop area (the overlay handles its own) leaves it.
      onCropEnd?.()
    } else if ((e.button === 0 || e.button === 2) && pencilTool && onPencilStart && !pencilDrag.current) {
      const p = toTexture(e.clientX, e.clientY)
      if (!p) return
      e.currentTarget.setPointerCapture(e.pointerId)
      onDragStart()
      if (onPencilStart(Math.floor(p.tx), Math.floor(p.ty), e.button === 2, e.shiftKey) === false) {
        onDragEnd(false)
        return
      }
      pencilDrag.current = true
      setQuickErase(e.button === 2)
      if (e.button === 2) placeEraserBox(e.clientX, e.clientY)
    } else if (e.button === 0 && bucketTool && onBucketFill) {
      const p = toTexture(e.clientX, e.clientY)
      if (p) onBucketFill(Math.floor(p.tx), Math.floor(p.ty))
    } else if (e.button === 0 && shapeTool && onShapeStart) {
      const p = toTexture(e.clientX, e.clientY)
      if (!p) return
      // The starting corner snaps like the rest of the drag (Alt = free).
      const s = e.altKey ? { x: Math.round(p.tx), y: Math.round(p.ty), guides: [] } : snapPoint(p.tx, p.ty, project.layers.filter((l) => l.visible), project.width, project.height, SNAP_DISTANCE / view.zoom)
      const ax = s.x
      const ay = s.y
      setGuides(s.guides)
      e.currentTarget.setPointerCapture(e.pointerId)
      shapeDrag.current = { id: onShapeStart(shapeTool, ax, ay), kind: shapeTool, ax, ay, moved: false }
    } else if (e.button === 0 && textTool) {
      const p = toTexture(e.clientX, e.clientY)
      if (p) onPlaceText(Math.round(p.tx), Math.round(p.ty))
    } else if (e.button === 0) {
      const id = pickLayer(e.clientX, e.clientY)
      const additive = e.shiftKey || e.metaKey || e.ctrlKey
      const layer = project.layers.find((l) => l.id === id)
      if (!layer) {
        // Empty space: clear the selection (unless extending it) and start a selection rectangle.
        if (!additive) onSelect([], 'set')
        e.currentTarget.setPointerCapture(e.pointerId)
        marqueeRef.current = { sx: e.clientX, sy: e.clientY, cx: e.clientX, cy: e.clientY, shift: additive, moved: false }
        return
      }
      if (additive) {
        onSelect([layer.id], 'toggle')
        return
      }
      const inGroup = selectedIds.includes(layer.id) && selectedIds.length > 1
      // A layer in a group first selects the whole group; clicking again (see pointer-up) drills into the layer.
      const members = layer.groupId === undefined ? [] : project.layers.filter((l) => l.groupId === layer.groupId && isSelectable(l))
      const pickGroup = !inGroup && members.length > 1 && !members.some((l) => selectedIds.includes(l.id))
      if (pickGroup) onSelect(members.map((l) => l.id), 'set')
      else if (!inGroup) onSelect([layer.id], 'set')
      const group = inGroup ? project.layers.filter((l) => selectedIds.includes(l.id) && isSelectable(l)) : pickGroup ? members : [layer]
      e.currentTarget.setPointerCapture(e.pointerId)
      layerDrag.current = { id: layer.id, start: layer, group, collapse: inGroup, px: e.clientX, py: e.clientY, moved: false }
      onDragStart()
    }
  }

  const onHandleDown = (e: React.PointerEvent, layer: Layer, hx: number, hy: number, lineEnd?: number) => {
    if (e.button !== 0 || spaceDown.current) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    layerDrag.current = { id: layer.id, start: layer, group: [layer], collapse: false, px: e.clientX, py: e.clientY, moved: false, handle: { hx, hy }, lineEnd }
    setResizeSnaps(new Map([[layer.id, effectSnapshot(layer)]]))
    onDragStart()
  }

  const onGroupHandleDown = (e: React.PointerEvent, box: Layer, members: Layer[], hx: number, hy: number) => {
    if (e.button !== 0 || spaceDown.current) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    layerDrag.current = { id: box.id, start: box, group: members, collapse: false, px: e.clientX, py: e.clientY, moved: false, handle: { hx, hy }, groupBox: true }
    setResizeSnaps(new Map(members.map((l) => [l.id, effectSnapshot(l)])))
    onDragStart()
  }

  const onProjectHandleDown = (e: React.PointerEvent, hx: number, hy: number) => {
    if (e.button !== 0 || spaceDown.current) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    projectDrag.current = { hx, hy, px: e.clientX, py: e.clientY, w: project.width, h: project.height, vx: view.x, vy: view.y, moved: false }
    onDragStart()
  }

  const toTexture = (clientX: number, clientY: number) => {
    const c = canvasRef.current?.getBoundingClientRect()
    if (!c) return null
    return {
      tx: ((clientX - c.left) / c.width) * project.width,
      ty: ((clientY - c.top) / c.height) * project.height,
    }
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    const l = selectedLayers.length === 1 ? selectedLayers[0] : undefined
    const p = toTexture(e.clientX, e.clientY)
    if (l && p && l.kind === 'text' && l.visible && !l.locked && shownContains(l, p.tx, p.ty, project.width, project.height)) onEditText(l.id)
  }

  /**
   * Top-most visible, unlocked layer whose bounds contain the given screen point (transparent areas count).
   * The clipped-away part of a layer that sticks out of the canvas doesn't count.
   */
  const pickLayer = (clientX: number, clientY: number, includeLocked = false): number | null => {
    const c = canvasRef.current?.getBoundingClientRect()
    if (!c) return null
    const tx = ((clientX - c.left) / c.width) * project.width
    const ty = ((clientY - c.top) / c.height) * project.height
    for (const l of project.layers) {
      if (l.visible && (includeLocked || !l.locked) && shownContains(l, tx, ty, project.width, project.height, PICK_TOLERANCE_PX / view.zoom)) return l.id
    }
    return null
  }

  // The browser's own menu never shows; layers get ours instead (locked ones too, so they can be unlocked).
  const onContextMenuEvent = (e: React.MouseEvent) => {
    e.preventDefault()
    if (pencilTool) return // the right button erases with drawing tools
    const p = toTexture(e.clientX, e.clientY)
    onContextMenu?.(e.clientX, e.clientY, pickLayer(e.clientX, e.clientY, true), p && { x: p.tx, y: p.ty })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    const ld = layerDrag.current
    const pd = projectDrag.current
    if (pd) {
      const r = resizeProject(pd.w, pd.h, pd.hx, pd.hy, (e.clientX - pd.px) / view.zoom, (e.clientY - pd.py) / view.zoom, keepProjectProportions !== e.shiftKey)
      if (r.width !== project.width || r.height !== project.height || pd.moved) {
        pd.moved = true
        // Keep the dragged edge under the pointer when the origin moves (left/top handles).
        setView((v) => ({ ...v, x: pd.vx - r.shiftX * v.zoom, y: pd.vy - r.shiftY * v.zoom }))
        onResizeProject?.(r)
      }
    }
    if (ld) {
      const c = canvasRef.current?.getBoundingClientRect()
      let patch: Partial<Layer> | null = null
      if (ld.lineEnd !== undefined && c) {
        // A line's end moves freely anywhere (the box, flips and angle follow); the other end stays put.
        let tx = ((e.clientX - c.left) / c.width) * project.width
        let ty = ((e.clientY - c.top) / c.height) * project.height
        if (e.altKey) {
          tx = Math.round(tx)
          ty = Math.round(ty)
          setGuides([])
        } else {
          const s = snapPoint(tx, ty, project.layers.filter((l) => l.visible && l.id !== ld.id), project.width, project.height, SNAP_DISTANCE / view.zoom)
          tx = s.x
          ty = s.y
          setGuides(s.guides)
        }
        const fixed = lineEndpoints(ld.start)[1 - ld.lineEnd]
        const extent = lineExtent(ld.start.shape)
        // Shift snaps to 45° about the fixed end; the box is then built start → end so the line keeps its direction.
        const [mx, my] = e.shiftKey ? constrainLineEnd(fixed.x, fixed.y, tx, ty) : [tx, ty]
        patch = ld.lineEnd === 1 ? lineBox(fixed.x, fixed.y, mx, my, extent) : lineBox(mx, my, fixed.x, fixed.y, extent)
      } else if (ld.handle && c) {
        const tx = ((e.clientX - c.left) / c.width) * project.width
        const ty = ((e.clientY - c.top) / c.height) * project.height
        // Shift temporarily flips the "keep proportions" setting.
        const keep = keepProportions !== e.shiftKey
        if (e.altKey) {
          patch = resizeLayer(ld.start, ld.handle.hx, ld.handle.hy, tx, ty, keep)
          setGuides([])
        } else {
          const ids = new Set(ld.groupBox ? ld.group.map((g) => g.id) : [ld.id])
          const r = snapResize(ld.start, ld.handle.hx, ld.handle.hy, tx, ty, keep, project.layers.filter((l) => l.visible && !ids.has(l.id)), project.width, project.height, SNAP_DISTANCE / view.zoom)
          patch = r.patch
          setGuides(r.guides)
        }
      } else if (!ld.handle) {
        let dx = (e.clientX - ld.px) / view.zoom
        let dy = (e.clientY - ld.py) / view.zoom
        // Snap the dragged layers to the canvas and other layers (Alt held = free move). The raw pointer delta
        // is used every time, so dragging past the snap distance releases it.
        const rawMoved = Math.round(dx) !== 0 || Math.round(dy) !== 0
        if (!e.altKey && rawMoved) {
          const ids = new Set(ld.group.map((g) => g.id))
          const others = project.layers.filter((l) => l.visible && !ids.has(l.id))
          const r = snapMove(ld.group, others, project.width, project.height, dx, dy, SNAP_DISTANCE / view.zoom)
          dx = r.dx
          dy = r.dy
          setGuides(r.guides)
          setGaps(r.gaps)
        } else {
          setGuides([])
          setGaps([])
        }
        patch = { x: Math.round(ld.start.x + dx), y: Math.round(ld.start.y + dy) }
        if (patch.x !== ld.start.x || patch.y !== ld.start.y || ld.moved) {
          ld.moved = true
          for (const g of ld.group) if (g.id !== ld.id) onDragLayer(g.id, { x: Math.round(g.x + dx), y: Math.round(g.y + dy) })
        }
      }
      if (patch && ld.groupBox) {
        const box = { ...ld.start, ...patch }
        const changed = box.x !== ld.start.x || box.y !== ld.start.y || box.w !== ld.start.w || box.h !== ld.start.h
        if (changed || ld.moved) {
          ld.moved = true
          for (const g of ld.group) onDragLayer(g.id, scaleLayerInBox(g, ld.start, box))
        }
      } else if (patch) {
        const changed = (Object.keys(patch) as (keyof Layer)[]).some((k) => patch[k] !== ld.start[k])
        if (changed || ld.moved) {
          ld.moved = true
          onDragLayer(ld.id, patch)
        }
      }
    }
    if (pencilDrag.current) {
      const p = toTexture(e.clientX, e.clientY)
      if (p) onPencilMove?.(Math.floor(p.tx), Math.floor(p.ty), e.shiftKey)
    }
    const sd = shapeDrag.current
    if (sd) {
      const p = toTexture(e.clientX, e.clientY)
      if (p) {
        // The dragged corner latches onto the canvas and other layers (not the shape being drawn); Alt = free.
        const s = e.altKey ? { x: Math.round(p.tx), y: Math.round(p.ty), guides: [] } : snapPoint(p.tx, p.ty, project.layers.filter((l) => l.visible && l.id !== sd.id), project.width, project.height, SNAP_DISTANCE / view.zoom)
        setGuides(s.guides)
        const bx = s.x
        const by = s.y
        if (bx !== sd.ax || by !== sd.ay) sd.moved = true
        if (sd.moved) onDragLayer(sd.id, shapeBox(sd.kind, sd.ax, sd.ay, bx, by, e.shiftKey))
      }
    }
    if (eraserTool || quickErase) placeEraserBox(e.clientX, e.clientY)
    if (shapeTool) {
      const box = wrapRef.current?.getBoundingClientRect()
      setToolPos({ x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) })
    }
    const m = marqueeRef.current
    if (m) {
      m.cx = e.clientX
      m.cy = e.clientY
      if (!m.moved && Math.hypot(m.cx - m.sx, m.cy - m.sy) >= MARQUEE_THRESHOLD) m.moved = true
      if (m.moved) {
        const box = wrapRef.current?.getBoundingClientRect()
        setMarquee({ sx: m.sx, sy: m.sy, cx: m.cx, cy: m.cy, ox: box?.left ?? 0, oy: box?.top ?? 0, hits: marqueeHits(m) })
      }
    }
    const overHandle = e.target instanceof Element && e.target.closest('.handle, .edge-hit') !== null
    setHoverId(d || ld || sd || m || overHandle || textTool || shapeTool || pencilTool || bucketTool ? null : pickLayer(e.clientX, e.clientY))
    if (d) {
      setView((v) => ({ ...v, x: d.vx + e.clientX - d.px, y: d.vy + e.clientY - d.py }))
    }
    const c = canvasRef.current?.getBoundingClientRect()
    if (c) {
      const x = Math.floor(((e.clientX - c.left) / c.width) * project.width)
      const y = Math.floor(((e.clientY - c.top) / c.height) * project.height)
      setCursor(x >= 0 && y >= 0 && x < project.width && y < project.height ? { x, y } : null)
    }
  }

  /** Selectable layers touched by the selection rectangle (ids, top-to-bottom). */
  const marqueeHits = (m: { sx: number; sy: number; cx: number; cy: number }) => {
    const a = toTexture(m.sx, m.sy)
    const b = toTexture(m.cx, m.cy)
    if (!a || !b) return []
    return project.layers.filter((l) => isSelectable(l) && shownIntersectsRect(l, a.tx, a.ty, b.tx, b.ty, project.width, project.height))
  }

  const endDrag = () => {
    if (pencilDrag.current) {
      pencilDrag.current = false
      setQuickErase(false)
      onDragEnd(true)
    }
    const sd = shapeDrag.current
    if (sd) {
      shapeDrag.current = null
      setGuides([])
      setGaps([])
      // A plain click drops a default-sized shape centred on the point.
      if (!sd.moved) onDragLayer(sd.id, clickBox(sd.kind, sd.ax, sd.ay))
      onDragEnd(true)
    }
    if (projectDrag.current) {
      onDragEnd(projectDrag.current.moved)
      projectDrag.current = null
    }
    if (layerDrag.current) {
      const ld = layerDrag.current
      onDragEnd(ld.moved)
      if (ld.collapse && !ld.moved) {
        onSelect([ld.id], 'set')
        if (ld.start.groupId !== undefined) onExpandGroup?.(ld.start.groupId)
      }
      layerDrag.current = null
      setResizeSnaps(null)
      setGuides([])
      setGaps([])
    }
    const m = marqueeRef.current
    if (m) {
      marqueeRef.current = null
      setMarquee(null)
      if (m.moved) onSelect(marqueeHits(m).map((l) => l.id), m.shift ? 'add' : 'set')
    }
    drag.current = null
    setPanning(false)
  }

  /** Highlight for a layer: its box, or for a line just the line itself, drawn in the selection colour. */
  const highlight = (layer: Layer, key: string, cls: string) => {
    const l = cropBox(layer) // a cropped layer is only its kept area
    const box = { left: view.x + l.x * view.zoom, top: view.y + l.y * view.zoom, width: l.w * view.zoom, height: l.h * view.zoom }
    if (!isLine(l)) return <div key={key} className={cls} style={{ ...box, transform: `rotate(${l.rotation}deg)` }} />
    const [a, b] = lineEnds(l.w, l.h, lineExtent(l.shape))
    return (
      <svg key={key} className="line-highlight" data-testid="line-highlight" style={{ ...box, transform: `rotate(${l.rotation}deg) scale(${l.flipX ? -1 : 1}, ${l.flipY ? -1 : 1})` }} viewBox={`0 0 ${l.w} ${l.h}`} preserveAspectRatio="none">
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      </svg>
    )
  }

  const selected = selectedLayers.length === 1 ? selectedLayers[0] : undefined
  // A group selected as a whole is highlighted by one box; its handles show when nothing else is selected with it.
  const groupBoxes = selectedGroups(project.layers, selectedIds)
  const boxedIds = new Set(groupBoxes.flatMap((g) => g.shown.map((l) => l.id)))
  const onlyGroup = groupBoxes.length === 1 && selectedLayers.every((l) => l.groupId === groupBoxes[0].id)

  const editing = project.layers.find((l) => l.id === editingId && l.kind === 'text')
  const hovered = project.layers.find((l) => l.id === hoverId)
  const marqueeHighlight = marquee ? marquee.hits.filter((l) => !selectedIds.includes(l.id)) : []
  const inset = showRulers ? RULER_SIZE : 0

  return (
    <div className="stage">
      <div className="frame">
        {showRulers && (
          <Rulers
            width={size.w}
            height={size.h}
            viewX={view.x}
            viewY={view.y}
            zoom={view.zoom}
            textureWidth={project.width}
            textureHeight={project.height}
            theme={theme}
          />
        )}
        <div
          ref={wrapRef}
          className={['viewport', panning && 'panning', textTool && 'text-tool', shapeTool && 'shape-tool', bucketTool && 'bucket-tool', pencilTool && !eraserTool && 'pencil-tool', pencilTool && (eraserTool || quickErase) && 'eraser-tool'].filter(Boolean).join(' ')}
          style={{ top: inset, left: inset }}
          onPointerDown={onPointerDown}
          onMouseDown={(e) => textTool && e.preventDefault()}
          onDoubleClick={onDoubleClick}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => {
            setToolPos(null)
            setEraserBox(null)
            setCursor(null)
            setHoverId(null)
          }}
          onAuxClick={(e) => e.preventDefault()}
          onContextMenu={onContextMenuEvent}
        >
          <canvas
            ref={outsideRef}
            className="workspace-layers"
            data-testid="workspace-layers"
            width={size.w}
            height={size.h}
          />
          <canvas
            ref={canvasRef}
            className={smoothZoomedOut && smoothPreview(view.zoom, window.devicePixelRatio) ? 'texture smooth' : 'texture'}
            width={project.width}
            height={project.height}
            style={{
              ['--zoom' as string]: view.zoom,
              // keep the transparency checkerboard a constant on-screen size
              backgroundSize: `${16 / view.zoom}px ${16 / view.zoom}px`,
              // an opaque background replaces the checkerboard
              ...(project.background.enabled && { backgroundImage: 'none', backgroundColor: 'transparent' }),
              width: project.width,
              height: project.height,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            }}
          />
          {showGrid && view.zoom >= GRID_MIN_ZOOM && (
            <div
              className="pixel-grid"
              style={{
                left: view.x,
                top: view.y,
                width: project.width * view.zoom,
                height: project.height * view.zoom,
                backgroundSize: `${view.zoom}px ${view.zoom}px`,
              }}
            />
          )}
          {projectSelected && (
            <div
              className="selection-outline"
              data-testid="project-outline"
              style={{ left: view.x, top: view.y, width: project.width * view.zoom, height: project.height * view.zoom }}
            >
              {EDGES.map(([hx, hy]) => (
                <div
                  key={`pedge${hx},${hy}`}
                  className={hx === 0 ? 'edge-hit horizontal' : 'edge-hit vertical'}
                  style={{
                    [hy === -1 ? 'top' : hy === 1 ? 'bottom' : hx === -1 ? 'left' : 'right']: 0,
                    cursor: `${handleCursor(hx, hy, 0)}-resize`,
                  }}
                  onPointerDown={(e) => onProjectHandleDown(e, hx, hy)}
                />
              ))}
              {HANDLES.map(([hx, hy]) => (
                <div
                  key={`phandle${hx},${hy}`}
                  className="handle"
                  style={{ left: `${(hx + 1) * 50}%`, top: `${(hy + 1) * 50}%`, cursor: `${handleCursor(hx, hy, 0)}-resize` }}
                  onPointerDown={(e) => onProjectHandleDown(e, hx, hy)}
                />
              ))}
            </div>
          )}
          {!cropEdit && !skewEdit && !distortEdit && hovered && !selectedIds.includes(hovered.id) && highlight(hovered, 'hover', 'selection-outline hover')}
          {marqueeHighlight.map((l) => highlight(l, `hit${l.id}`, 'selection-outline hover'))}
          {!hideOutline && !cropEdit && !skewEdit && !distortEdit && selectedLayers.length > 1 && selectedLayers.filter((l) => !boxedIds.has(l.id)).map((l) => highlight(l, `sel${l.id}`, 'selection-outline'))}
          {!hideOutline && !cropEdit && !skewEdit && !distortEdit && groupBoxes.map(({ id, box, resizable }) => (
            <div
              key={`group${id}`}
              className="selection-outline"
              data-testid="group-outline"
              style={{ left: view.x + box.x * view.zoom, top: view.y + box.y * view.zoom, width: box.w * view.zoom, height: box.h * view.zoom }}
            >
              {onlyGroup && resizable.length > 0 && <ResizeHandles rotation={0} handles={CORNER_HANDLES} edges onDown={(e, hx, hy) => onGroupHandleDown(e, box, resizable, hx, hy)} />}
            </div>
          ))}
          {selected && !hideOutline && !cropEdit && !skewEdit && !distortEdit && (() => {
            const sb = cropBox(selected)
            return (
            <div
              className={selected.kind === 'shape' && selected.shape?.kind === 'line' ? 'selection-outline line' : 'selection-outline'}
              style={{
                left: view.x + sb.x * view.zoom,
                top: view.y + sb.y * view.zoom,
                width: sb.w * view.zoom,
                height: sb.h * view.zoom,
                transform: `rotate(${selected.rotation}deg)`,
              }}
            >
              {selected.visible &&
                !selected.locked &&
                editingId !== selected.id &&
                <ResizeHandles
                  rotation={selected.rotation}
                  handles={isLine(selected) ? lineHandles(selected) : CORNER_HANDLES}
                  edges={!isLine(selected)}
                  onDown={(e, hx, hy, i) => onHandleDown(e, selected, hx, hy, isLine(selected) ? i : undefined)}
                />}
            </div>
            )
          })()}
          {cropEdit && (() => {
            const l = project.layers.find((x) => x.id === cropEdit.id)
            return l && <CropOverlay layer={l} rect={cropEdit.rect} view={view} toTexture={toTexture} onChange={(r) => onCropChange?.(r)} />
          })()}
          {skewEdit && (() => {
            const l = project.layers.find((x) => x.id === skewEdit.id)
            if (!l) return null
            const fx = l.effects?.find((e) => e.type === 'skew')
            const input = effectRect(l, fx) ?? { x0: -l.w / 2, y0: -l.h / 2, x1: l.w / 2, y1: l.h / 2 }
            const bounds = effectRect(shownLayer(l, undefined, skewEdit)) ?? input
            return <SkewOverlay layer={l} skew={skewEdit} input={input} bounds={bounds} view={view} toTexture={toTexture} onChange={(k) => onSkewChange?.(k)} />
          })()}
          {skewEdit && (
            <div className="skew-bar" data-testid="skew-bar" onPointerDown={(e) => e.stopPropagation()}>
              <span>Skew {skewEdit.x}° / {skewEdit.y}°</span>
              <button type="button" onClick={() => onSkewChange?.({ x: 0, y: 0 })}>Reset</button>
              <button type="button" onClick={() => onSkewEnd?.(false)}>Cancel</button>
              <button type="button" className="primary" onClick={() => onSkewEnd?.(true)}>Apply</button>
            </div>
          )}
          {distortEdit && (() => {
            const l = project.layers.find((x) => x.id === distortEdit.id)
            return l && <DistortOverlay layer={l} quad={distortEdit.points} view={view} toTexture={toTexture} onChange={(q) => onDistortChange?.(q)} />
          })()}
          {distortEdit && (
            <div className="skew-bar" data-testid="distort-bar" onPointerDown={(e) => e.stopPropagation()}>
              <span>Distort</span>
              <button type="button" onClick={() => onDistortChange?.(FULL_QUAD)}>Reset</button>
              <button type="button" onClick={() => onDistortEnd?.(false)}>Cancel</button>
              <button type="button" className="primary" onClick={() => onDistortEnd?.(true)}>Apply</button>
            </div>
          )}
          {selected && showGradient && !hideOutline && selected.visible && !selected.locked && editingId !== selected.id && selected.shape?.gradient && (
            <GradientHandles layer={selected} view={view} toTexture={toTexture} onDragStart={onDragStart} onDragLayer={onDragLayer} onDragEnd={onDragEnd} />
          )}
          {editing && (
            <TextEditor
              key={editing.id}
              layer={editing}
              view={view}
              selectAll={selectAllOnEdit}
              onChange={(c) => onTextChange(editing.id, c)}
              onEnd={onTextEnd}
            />
          )}
          {pencilTool && (eraserTool || quickErase) && eraserBox && (
            <div className="eraser-outline" data-testid="eraser-outline" style={{ left: eraserBox.x, top: eraserBox.y, width: eraserBox.s, height: eraserBox.s }} />
          )}
          {shapeTool && toolPos && (
            <div className="shape-cursor" data-testid="shape-cursor" style={{ left: toolPos.x + 10, top: toolPos.y - 24 }}>
              <ShapeIcon shape={makeShapeData(shapeTool)} w={16} h={16} size={16} variant="outline" />
            </div>
          )}
          {guides.map((g) => (
            <div
              key={`guide${g.axis}${g.pos}`}
              className={`snap-guide ${g.axis}`}
              data-testid="snap-guide"
              style={
                g.axis === 'x'
                  ? { left: view.x + g.pos * view.zoom, top: view.y + g.from * view.zoom, height: (g.to - g.from) * view.zoom }
                  : { top: view.y + g.pos * view.zoom, left: view.x + g.from * view.zoom, width: (g.to - g.from) * view.zoom }
              }
            />
          ))}
          {gaps.map((g, i) => (
            <div
              key={`gap${i}`}
              className={`snap-gap ${g.axis}`}
              data-testid="snap-gap"
              style={
                g.axis === 'x'
                  ? { left: view.x + g.from * view.zoom, top: view.y + g.at * view.zoom, width: (g.to - g.from) * view.zoom }
                  : { top: view.y + g.from * view.zoom, left: view.x + g.at * view.zoom, height: (g.to - g.from) * view.zoom }
              }
            >
              <span>{g.label}</span>
            </div>
          ))}
          {marquee && (
            <div
              className="marquee"
              style={{
                left: Math.min(marquee.sx, marquee.cx) - marquee.ox,
                top: Math.min(marquee.sy, marquee.cy) - marquee.oy,
                width: Math.abs(marquee.cx - marquee.sx),
                height: Math.abs(marquee.cy - marquee.sy),
              }}
            />
          )}
          <div
            className="project-label"
            style={{ left: view.x, top: view.y - 20 }}
            onPointerDown={(e) => {
              if (e.button !== 0 || spaceDown.current || textTool) return
              e.stopPropagation()
              onSelectProject?.()
            }}
          >
            {project.name}
          </div>
        </div>
        {toolbox && (
          <div className="toolbox-layer" style={{ top: inset, left: inset }}>
            {toolbox}
          </div>
        )}
      </div>
      <footer className="statusbar">
        <span>
          {project.width}×{project.height}
        </span>
        <span className="spacer" />
        <span className="coords">{cursor ? `${cursor.x}, ${cursor.y}` : '–'}</span>
        <button onClick={() => zoomCenter(0.8)} aria-label="Zoom out">−</button>
        <span className="zoom">{Math.round(view.zoom * 100)}%</span>
        <button onClick={() => zoomCenter(1.25)} aria-label="Zoom in">+</button>
        <button onClick={fit}>Fit</button>
        <button onClick={setZoom100}>100%</button>
      </footer>
    </div>
  )
}
