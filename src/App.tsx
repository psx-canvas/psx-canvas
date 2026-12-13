import { IconArrowBackUp, IconSelectAll, IconArrowForwardUp, IconStackForward, IconClipboard, IconCopy, IconEye, IconEyeOff, IconFilePlus, IconFileExport, IconFolderOpen, IconDeviceFloppy, IconLock, IconLockOpen, IconPhoto, IconScissors, IconStackBackward, IconFolderPlus, IconFolderOff, IconTypography, IconSquareLetterU, IconTrash, IconRectangle, IconCircle, IconLine, IconTriangle, IconStar, IconPolygon, IconShape, IconPencil } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from './components/ConfirmDialog'
import { ContextMenu } from './components/ContextMenu'
import { ImportDialog } from './components/ImportDialog'
import { NewProjectDialog } from './components/NewProjectDialog'
import { ProjectPanel } from './components/ProjectPanel'
import { PropertiesPanel } from './components/PropertiesPanel'
import { Toolbox } from './components/Toolbox'
import { Sidebar } from './components/Sidebar'
import { Toolbar, type MenuDef, type MenuItem } from './components/Toolbar'
import { Viewport } from './components/Viewport'
import { isExternalPaste, makeClipboard, pasteClip, writeSystemClipboard, type LayerClipboard } from './lib/clipboard'
import { textShortcut, textShortcutPatch, type TextShortcut } from './lib/textShortcuts'
import { fillLayer, trimDrawing, canDrawOn, DEFAULT_ERASER, DEFAULT_PENCIL, type EraserSettings, makeDrawingLayer, sameDrawing, strokeLayer, type PencilSettings } from './lib/drawing'
import { DEFAULT_TOOL, TOOLS, toolDef, type ToolId } from './lib/tools'
import type { ImportOptionId } from './lib/importOptions'
import { isLine, type Layer, type LayerKind, type LayerPatch } from './lib/layers'
import { isNoSkew, type SkewAngles } from './lib/skew'
import { FULL_QUAD, sameQuad, type Quad } from './lib/distort'
import { distortOf, hasDistort, withDistort, cropOf, FULL_CROP, hasSkew, skewOf as skewOfLayer, withSkew, isFullCrop, makeEffect, withCrop, type CropRect, type Effect } from './lib/effects'
import { makeShapeLayer, SHAPE_LABELS, type ShapeKind } from './lib/shapes'
import { makeTextLayer, patchLayer, sameText, withText, withTextProps } from './lib/textLayer'
import { applySelection, selectableIds, type SelectMode } from './lib/selection'
import { arrangeLayers, canGroup, canUngroup, cleanGroups, effectiveProject, groupLayers, groupMembers, moveGroupTo, moveLayersTo, ungroupLayers, type ArrangeOp } from './lib/groups'
import { useHistory } from './lib/history'
import { createProject, type Project } from './lib/project'
import type { ProjectResize } from './lib/projectResize'
import { useFileDrop } from './lib/useFileDrop'
import { readAutosave } from './lib/autosaveStore'
import { canPickFiles, deserializeProject, isProjectFile, pickProjectFile, PROJECT_EXT, saveProjectFile, type FileHandle } from './lib/projectFile'
import { useAutosave } from './lib/useAutosave'
import { useTheme } from './lib/theme'
import { blockPageZoom } from './lib/pageZoom'
import { IMAGE_ACCEPT, UV_ACCEPT, loadImageLayer, loadUVLayer } from './lib/uvLoader'

const NAME_MAX = 24
const STATUS_TEXT = { idle: null, saving: 'Saving...', saved: 'Autosaved', failed: 'Autosave failed' } as const
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = IS_MAC ? '⌘' : 'Ctrl+'

/** How long the selection outline stays hidden after the last border edit. */
const OUTLINE_HIDE_MS = 800

/** Hotkeys that enter shape insert mode. */
const SHAPE_KEYS: Record<string, ShapeKind> = { r: 'rectangle', o: 'oval', l: 'line' }
const SHAPE_ICONS: Record<ShapeKind, ReactNode> = {
  rectangle: <IconRectangle size={14} />,
  oval: <IconCircle size={14} />,
  line: <IconLine size={14} />,
  triangle: <IconTriangle size={14} />,
  star: <IconStar size={14} />,
  polygon: <IconPolygon size={14} />,
}
const SHAPE_HOTKEYS: Partial<Record<ShapeKind, string>> = { rectangle: 'R', oval: 'O', line: 'L' }

/** Skew works on any layer except lines (which have no area). */
const canSkew = (l: Layer) => !isLine(l)

export default function App() {
  // A blank 512×512 project is created on startup.
  const { state: project, canUndo, canRedo, commit, preview, record, reset, undo, redo } = useHistory(() => createProject())
  // `fresh` is the untouched new project (never autosaved). `saved` is the version last written to a file by the
  // user; null means nothing matches (e.g. a restored autosave), so the project counts as unsaved. Because
  // history snapshots are shared objects, undoing back to the saved state makes it clean again.
  const [openGroups, setOpenGroups] = useState<Set<number>>(new Set())
  const expandGroup = useCallback((id: number) => setOpenGroups((s) => (s.has(id) ? s : new Set(s).add(id))), [])
  const [fresh, setFresh] = useState<Project | null>(project)
  const [saved, setSaved] = useState<Project | null>(project)
  const [restored, setRestored] = useState(false)
  const dirty = project !== saved
  const fileHandle = useRef<FileHandle | null>(null)
  // A pending "discard unsaved changes?" question.
  const [discard, setDiscard] = useState<{ message: string; confirm: () => void } | null>(null)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  // The project itself is selected (shows project properties); mutually exclusive with a layer selection.
  const [projectSel, setProjectSel] = useState(false)
  const [exportFlash, setExportFlash] = useState(0)
  const [keepProject, setKeepProject] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [showRulers, setShowRulers] = useState(true)
  // Keep-proportions is remembered per layer kind: on for images, off for text (its box is free-form).
  const [keepByKind, setKeepByKind] = useState<Record<LayerKind, boolean>>({ image: true, uv: true, text: false, shape: false, drawing: true })
  const [showGrid, setShowGrid] = useState(true)
  const [smoothZoomedOut, setSmoothZoomedOut] = useState(true)
  const [importFiles, setImportFiles] = useState<File[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const openInput = useRef<HTMLInputElement>(null)
  const uvInput = useRef<HTMLInputElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const dragBase = useRef<Project | null>(null)
  // The selection outline hides briefly while a border effect is edited, so the border can be seen unobstructed.
  const [outlineHidden, setOutlineHidden] = useState(false)
  // The shape fill colour picker is open: the selected gradient's handles show on the canvas.
  const [gradientEditing, setGradientEditing] = useState(false)
  // Crop mode: the layer being cropped and the rectangle (fractions of its box) as edited so far. Nothing is written
  // to the project until the mode ends with the crop kept, so Escape can simply drop it.
  const [cropEdit, setCropEdit] = useState<{ id: number; rect: CropRect; /** The crop effect was just added by starting crop mode (cancelling removes it again). */ added?: boolean } | null>(null)
  const outlineTimer = useRef<number>(undefined)
  const hideOutlineBriefly = useCallback(() => {
    setOutlineHidden(true)
    window.clearTimeout(outlineTimer.current)
    outlineTimer.current = window.setTimeout(() => setOutlineHidden(false), OUTLINE_HIDE_MS)
  }, [])
  useEffect(() => () => window.clearTimeout(outlineTimer.current), [])
  useEffect(() => blockPageZoom(), [])
  const [textTool, setTextTool] = useState(false)
  // Shape insert mode: the kind to draw next (mutually exclusive with the text tool).
  const [shapeTool, setShapeTool] = useState<ShapeKind | null>(null)
  // The Toolbox tool: Select (default) or a persistent drawing tool. Text/shape insert modes take over from it.
  const [tool, setTool] = useState<ToolId>(DEFAULT_TOOL)
  const [pencil, setPencil] = useState<PencilSettings>(DEFAULT_PENCIL)
  const [eraser, setEraser] = useState<EraserSettings>(DEFAULT_ERASER)
  const changeEraser = useCallback((patch: Partial<EraserSettings>) => setEraser((e) => ({ ...e, ...patch })), [])
  const changePencil = useCallback((patch: Partial<PencilSettings>) => setPencil((p) => ({ ...p, ...patch })), [])
  const chooseTool = useCallback((t: ToolId) => {
    setTool(t)
    setTextTool(false)
    setShapeTool(null)
  }, [])
  const startShapeTool = useCallback((kind: ShapeKind) => {
    setTextTool(false)
    setTool('select')
    setShapeTool(kind)
  }, [])
  const startTextTool = useCallback(() => {
    setShapeTool(null)
    setTool('select')
    setTextTool(true)
  }, [])
  const [editingId, setEditingId] = useState<number | null>(null)
  const [selectAllOnEdit, setSelectAllOnEdit] = useState(false)
  // Project as it was before the current text edit began, so the whole edit is one undo step.
  const textEdit = useRef<{ id: number; base: Project; isNew: boolean } | null>(null)
  // What Copy/Cut last captured, plus where the right-click menu is open (`at` = texture point for "Paste here").
  const clipboard = useRef<LayerClipboard | null>(null)
  const [hasClipboard, setHasClipboard] = useState(false)
  // Effects have their own clipboard, filled from the panel's effect menus.
  const [effectClipboard, setEffectClipboard] = useState<Effect[] | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; at: { x: number; y: number } | null; onLayer: boolean } | null>(null)
  const closeContextMenu = useCallback(() => setContextMenu(null), [])
  const { pref: themePref, resolved: resolvedTheme, set: setTheme } = useTheme()

  // The selection can go stale after undo/redo; only honour it while the layer exists.
  const rawSelected = useMemo(
    () => project.layers.filter((l) => selectedIds.includes(l.id)),
    [project.layers, selectedIds],
  )
  const selection = useMemo(() => rawSelected.map((l) => l.id), [rawSelected])
  // What the canvas and panels see: a layer in a hidden/locked group counts as hidden/locked itself.
  const view = useMemo(() => effectiveProject(project), [project])
  const selectedLayers = useMemo(() => view.layers.filter((l) => selection.includes(l.id)), [view.layers, selection])
  const hasSelection = selection.length > 0

  const select = useCallback(
    (ids: number[], mode: SelectMode = 'set') => {
      setSelectedIds((cur) => applySelection(cur, ids, mode))
      setProjectSel(false)
    },
    [],
  )
  const selectProject = useCallback(() => {
    setSelectedIds([])
    setProjectSel(true)
  }, [])
  // The flash is a one-off: clear it so reopening the project panel later doesn't replay it.
  useEffect(() => {
    if (!exportFlash) return
    const t = setTimeout(() => setExportFlash(0), 1300)
    return () => clearTimeout(t)
  }, [exportFlash])
  // Selecting layers by any route (paste, new text, …) leaves the project.
  if (selection.length && projectSel) setProjectSel(false)
  const projectChange = useCallback((patch: Partial<Project>) => commit((p) => ({ ...p, ...patch })), [commit])
  // Canvas handle drag: always derived from the project as it was when the drag began.
  const resizeProjectLive = useCallback(
    ({ width, height, shiftX, shiftY }: ProjectResize) => {
      const base = dragBase.current
      if (!base) return
      preview(() => ({
        ...base,
        width,
        height,
        layers: shiftX || shiftY ? base.layers.map((l) => ({ ...l, x: l.x + shiftX, y: l.y + shiftY })) : base.layers,
      }))
    },
    [preview],
  )
  const projectPreview = useCallback((patch: Partial<Project>) => preview((p) => ({ ...p, ...patch })), [preview])

  const deleteSelected = useCallback(() => {
    if (!selection.length) return
    commit((p) => cleanGroups({ ...p, layers: p.layers.filter((l) => !selection.includes(l.id)) }))
    setSelectedIds([])
  }, [selection, commit])

  const copySelection = useCallback(() => {
    if (!rawSelected.length) return
    const wholeGroups = project.groups.filter((g) => groupMembers(project, g.id).every((l) => selection.includes(l.id)))
    const clip = makeClipboard(rawSelected, wholeGroups.filter((g) => rawSelected.some((l) => l.groupId === g.id)))
    clipboard.current = clip
    setHasClipboard(true)
    void writeSystemClipboard(clip)
  }, [rawSelected, project, selection])

  const cutSelection = useCallback(() => {
    copySelection()
    deleteSelected()
  }, [copySelection, deleteSelected])

  /** Pastes exact copies on top and selects them: in place, or centred on a texture point. */
  const pasteClipboard = useCallback(
    (at?: { x: number; y: number } | null) => {
      const clip = clipboard.current
      if (!clip) return
      const { layers, groups } = pasteClip(clip, at ?? undefined)
      commit((p) => ({ ...p, layers: [...layers, ...p.layers], groups: [...groups, ...p.groups] }))
      setSelectedIds(layers.map((l) => l.id))
    },
    [commit],
  )

  const arrangeSelected = useCallback((op: ArrangeOp) => commit((p) => arrangeLayers(p, selection, op)), [commit, selection])

  /**
   * Locks/hides the selection, or reverses it when everything already is. Groups that are entirely selected
   * (e.g. by clicking their row) are toggled as a group; other layers individually.
   */
  const toggleSelected = useCallback(
    (key: 'visible' | 'locked') => {
      const whole = project.groups.filter((g) => groupMembers(project, g.id).every((l) => selection.includes(l.id)) && selection.some((id) => project.layers.find((l) => l.id === id)?.groupId === g.id))
      const wholeIds = new Set(whole.map((g) => g.id))
      const loose = rawSelected.filter((l) => l.groupId === undefined || !wholeIds.has(l.groupId))
      const flags = [...whole, ...loose].map((x) => x[key])
      const next = key === 'locked' ? !flags.every(Boolean) : flags.every((v) => !v)
      commit((p) => ({
        ...p,
        groups: p.groups.map((g) => (wholeIds.has(g.id) ? { ...g, [key]: next } : g)),
        layers: p.layers.map((l) => (loose.some((x) => x.id === l.id) ? { ...l, [key]: next } : l)),
      }))
    },
    [commit, selection, rawSelected, project],
  )

  const groupSelected = useCallback(() => {
    const r = groupLayers(project, selection)
    if (!r) return
    commit(() => r.project)
  }, [project, selection, commit])
  const ungroupSelected = useCallback(() => commit((p) => ungroupLayers(p, selection)), [commit, selection])
  const toggleGroup = useCallback(
    (id: number, key: 'visible' | 'locked') =>
      commit((p) => ({ ...p, groups: p.groups.map((g) => (g.id === id ? { ...g, [key]: !g[key] } : g)) })),
    [commit],
  )
  const renameGroup = useCallback(
    (id: number, name: string) => commit((p) => ({ ...p, groups: p.groups.map((g) => (g.id === id ? { ...g, name } : g)) })),
    [commit],
  )
  const moveLayers = useCallback((ids: number[], at: number, groupId: number | null) => commit((p) => moveLayersTo(p, ids, at, groupId)), [commit])
  const moveGroup = useCallback((id: number, at: number) => commit((p) => moveGroupTo(p, id, at)), [commit])
  const groupContextMenu = useCallback(
    (x: number, y: number, groupId: number) => {
      setSelectedIds(groupMembers(project, groupId).map((l) => l.id))
      setContextMenu({ x, y, at: null, onLayer: true })
    },
    [project],
  )

  const openContextMenu = useCallback(
    (x: number, y: number, layerId: number | null, at: { x: number; y: number } | null) => {
      // Right-clicking a layer outside the selection selects it; inside, the menu acts on the whole selection.
      if (layerId !== null && !selection.includes(layerId)) setSelectedIds([layerId])
      setContextMenu({ x, y, at, onLayer: layerId !== null })
    },
    [selection],
  )

  const selectAll = useCallback(() => setSelectedIds(selectableIds(view.layers)), [view.layers])

  const toggleLayer = useCallback(
    (id: number, key: 'visible' | 'locked') =>
      commit((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, [key]: !l[key] } : l)) })),
    [commit],
  )

  const renameLayer = useCallback(
    (id: number, name: string) =>
      commit((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, name } : l)) })),
    [commit],
  )
  const renameProject = useCallback((name: string) => commit((p) => ({ ...p, name })), [commit])

  /** Applies a patch to every selected layer (locked ones too: locking only guards the canvas); a function can tailor it per layer (null = skip). */
  const mapSelected = useCallback(
    (patch: LayerPatch) => (p: Project): Project => ({
      ...p,
      layers: p.layers.map((l) => {
        if (!selection.includes(l.id)) return l
        const own = typeof patch === 'function' ? patch(l) : patch
        return own ? patchLayer(l, own) : l
      }),
    }),
    [selection],
  )
  const updateSelected = useCallback((patch: LayerPatch) => commit(mapSelected(patch)), [commit, mapSelected])
  const previewSelected = useCallback((patch: LayerPatch) => preview(mapSelected(patch)), [preview, mapSelected])

  // Skew mode: the layer being skewed and the angles as edited so far. Like crop, nothing is written to the project
  // until it ends with the skew kept, so Escape can simply drop it.
  const [skewEdit, setSkewEdit] = useState<({ id: number; /** The skew effect was just added by starting skew mode (cancelling removes it again). */ added?: boolean } & SkewAngles) | null>(null)
  const startSkew = useCallback(() => {
    const l = selectedLayers.length === 1 ? selectedLayers[0] : undefined
    const s = l && canSkew(l) ? skewOfLayer(l) : null
    if (l && canSkew(l)) setSkewEdit({ id: l.id, x: s?.x ?? 0, y: s?.y ?? 0 })
  }, [selectedLayers])
  /** Adds the skew effect to the selected layer and starts skew mode on it. */
  const addSkew = useCallback(() => {
    const l = selectedLayers.length === 1 ? selectedLayers[0] : undefined
    if (!l || !canSkew(l) || hasSkew(l)) return
    commit((p) => ({ ...p, layers: p.layers.map((x) => (x.id === l.id ? { ...x, effects: [...(x.effects ?? []), makeEffect('skew')] } : x)) }))
    setSkewEdit({ id: l.id, x: 0, y: 0, added: true })
  }, [selectedLayers, commit])
  /** Leaves skew mode, keeping the edited skew (one undo step) or, with `keep` false, restoring the layer as it was. */
  const endSkew = useCallback(
    (keep: boolean) => {
      if (!skewEdit) return
      const { id, added, x, y } = skewEdit
      setSkewEdit(null)
      const before = project.layers.find((l) => l.id === id)
      if (!before) return
      const existing = before.effects?.find((e) => e.type === 'skew')
      const apply = (a: SkewAngles | null) => commit((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, effects: withSkew(l.effects, a) } : l)) }))
      // An effect added only to start skew mode goes away again when cancelled or left flat.
      if (!keep || isNoSkew({ x, y })) {
        if (existing && (added || keep)) apply(null)
        return
      }
      if (existing?.type === 'skew' && existing.x === x && existing.y === y) return
      apply({ x, y })
    },
    [skewEdit, project.layers, commit],
  )
  // Selecting anything else (or deleting the layer) ends skew mode, keeping the skew.
  useEffect(() => {
    if (!skewEdit) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to selection changes made anywhere in the app
    if (selection.length !== 1 || selection[0] !== skewEdit.id) endSkew(true)
  }, [skewEdit, selection, project.layers, endSkew])
  useEffect(() => {
    if (!skewEdit) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if ((e.key !== 'Escape' && e.key !== 'Enter') || (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return
      e.stopImmediatePropagation()
      endSkew(e.key === 'Enter')
    }
    // Capture phase, so it runs before the global Escape (which resets tools).
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [skewEdit, endSkew])

  const startCrop = useCallback(() => {
    const l = selectedLayers.length === 1 ? selectedLayers[0] : undefined
    if (l && l.kind === 'image') setCropEdit({ id: l.id, rect: cropOf(l) ?? FULL_CROP })
  }, [selectedLayers])
  /** Adds the crop effect to the selected image and starts crop mode on it. */
  const addCrop = useCallback(() => {
    const l = selectedLayers.length === 1 ? selectedLayers[0] : undefined
    if (!l || l.kind !== 'image' || l.effects?.some((e) => e.type === 'crop')) return
    commit((p) => ({ ...p, layers: p.layers.map((x) => (x.id === l.id ? { ...x, effects: [...(x.effects ?? []), makeEffect('crop')] } : x)) }))
    setCropEdit({ id: l.id, rect: FULL_CROP, added: true })
  }, [selectedLayers, commit])
  /** Leaves crop mode, keeping the edited crop (one undo step) or, with `keep` false, restoring the layer as it was. */
  const endCrop = useCallback(
    (keep: boolean) => {
      if (!cropEdit) return
      const { id, rect, added } = cropEdit
      setCropEdit(null)
      const before = project.layers.find((l) => l.id === id)
      if (!before) return
      const existing = before.effects?.find((e) => e.type === 'crop')
      const apply = (r: CropRect | null) => commit((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, effects: withCrop(l.effects, r) } : l)) }))
      // An effect added only to start crop mode goes away again when cancelled or left whole.
      if (!keep || isFullCrop(rect)) {
        if (existing && (added || keep)) apply(null)
        return
      }
      if (existing?.type === 'crop' && existing.x === rect.x && existing.y === rect.y && existing.w === rect.w && existing.h === rect.h) return
      apply(rect)
    },
    [cropEdit, project.layers, commit],
  )
  // Selecting anything else (or deleting the layer) ends crop mode, keeping the crop.
  useEffect(() => {
    if (!cropEdit) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to selection changes made anywhere in the app
    if (selection.length !== 1 || selection[0] !== cropEdit.id) endCrop(true)
  }, [cropEdit, selection, project.layers, endCrop])
  useEffect(() => {
    if (!cropEdit) return
    const onEsc = (e: KeyboardEvent) => {
      const t = e.target
      if (e.key !== 'Escape' || (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      e.stopImmediatePropagation()
      endCrop(false)
    }
    // Capture phase, so it runs before the global Escape (which resets tools).
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [cropEdit, endCrop])

  // Distort mode: works like skew mode, on the four corners.
  const [distortEdit, setDistortEdit] = useState<{ id: number; points: Quad; /** The effect was just added by starting distort mode. */ added?: boolean } | null>(null)
  const startDistort = useCallback(() => {
    const l = selectedLayers.length === 1 ? selectedLayers[0] : undefined
    if (l && !isLine(l)) setDistortEdit({ id: l.id, points: distortOf(l) ?? FULL_QUAD })
  }, [selectedLayers])
  /** Adds the distort effect to the selected layer and starts distort mode on it. */
  const addDistort = useCallback(() => {
    const l = selectedLayers.length === 1 ? selectedLayers[0] : undefined
    if (!l || isLine(l) || hasDistort(l)) return
    commit((p) => ({ ...p, layers: p.layers.map((x) => (x.id === l.id ? { ...x, effects: [...(x.effects ?? []), makeEffect('distort')] } : x)) }))
    setDistortEdit({ id: l.id, points: FULL_QUAD, added: true })
  }, [selectedLayers, commit])
  /** Leaves distort mode, keeping the corners (one undo step) or, with `keep` false, restoring the layer as it was. */
  const endDistort = useCallback(
    (keep: boolean) => {
      if (!distortEdit) return
      const { id, points, added } = distortEdit
      setDistortEdit(null)
      const before = project.layers.find((l) => l.id === id)
      if (!before) return
      const existing = before.effects?.find((e) => e.type === 'distort')
      const apply = (q: Quad | null) => commit((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, effects: withDistort(l.effects, q) } : l)) }))
      // An effect added only to start distort mode goes away again when cancelled or left undistorted.
      if (!keep || sameQuad(points, FULL_QUAD)) {
        if (existing && (added || keep)) apply(null)
        return
      }
      if (existing?.type === 'distort' && sameQuad(existing.points, points)) return
      apply(points)
    },
    [distortEdit, project.layers, commit],
  )
  // Selecting anything else (or deleting the layer) ends distort mode, keeping the corners.
  useEffect(() => {
    if (!distortEdit) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to selection changes made anywhere in the app
    if (selection.length !== 1 || selection[0] !== distortEdit.id) endDistort(true)
  }, [distortEdit, selection, project.layers, endDistort])
  useEffect(() => {
    if (!distortEdit) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if ((e.key !== 'Escape' && e.key !== 'Enter') || (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return
      e.stopImmediatePropagation()
      endDistort(e.key === 'Enter')
    }
    // Capture phase, so it runs before the global Escape (which resets tools).
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [distortEdit, endDistort])

  // The stroke in progress: the layer as it is being drawn (its bitmap is private to the gesture, so segments are
  // painted onto it in place), what it was before (to spot a stroke that changed nothing) and the last pixel.
  const stroke = useRef<{ layer: Layer; before?: Layer; last: { x: number; y: number }; erase: boolean; width: number; base: Layer; origin: { x: number; y: number } } | null>(null)
  // Where the last stroke ended, so Shift+click can continue with a straight line from there.
  const lastEnd = useRef<{ id: number; x: number; y: number } | null>(null)
  // Dragging previews live and becomes a single undo step when released.
  const onDragStart = useCallback(() => {
    dragBase.current = project
  }, [project])
  const onDragLayer = useCallback(
    (id: number, patch: Partial<Layer>) =>
      preview((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? patchLayer(l, patch) : l)) })),
    [preview],
  )
  const onDragEnd = useCallback(
    (moved: boolean) => {
      const s = stroke.current
      stroke.current = null
      if (s?.before && dragBase.current && sameDrawing(s.before, s.layer)) {
        // Painting over pixels that already look that way: no undo step (and the old bitmap stays).
        const base = dragBase.current
        dragBase.current = null
        preview(() => base) // the exact earlier snapshot, so the project doesn't even count as modified
        return
      }
      if (s?.erase && dragBase.current) {
        // Erasing shrinks the drawing's box to what is left; with nothing left the layer goes away.
        const trimmed = trimDrawing(s.layer)
        if (trimmed !== s.layer) {
          preview((p) => ({ ...p, layers: trimmed ? p.layers.map((l) => (l.id === trimmed.id ? trimmed : l)) : p.layers.filter((l) => l.id !== s.layer.id) }))
          if (!trimmed) setSelectedIds((ids) => ids.filter((id) => id !== s.layer.id))
        }
      }
      if (moved && dragBase.current) record(dragBase.current)
      dragBase.current = null
    },
    [record, preview],
  )
  // With several layers selected, proportions stay linked only if they are for every kind in the selection.
  const keepProportions = selectedLayers.length
    ? selectedLayers.every((l) => keepByKind[l.kind])
    : keepByKind.image
  const setKeepProportions = (v: boolean) =>
    setKeepByKind((k) => ({ ...k, ...Object.fromEntries(selectedLayers.map((l) => [l.kind, v])) }))

  const placeText = useCallback(
    (x: number, y: number) => {
      const layer = makeTextLayer(x, y)
      textEdit.current = { id: layer.id, base: project, isNew: true }
      preview((p) => ({ ...p, layers: [layer, ...p.layers] }))
      setSelectedIds([layer.id])
      setTextTool(false)
      setSelectAllOnEdit(false)
      setEditingId(layer.id)
    },
    [project, preview],
  )

  /** Starts a shape at a point: the layer appears at once (as a preview) and is sized by the drag that follows. */
  const placeShape = useCallback(
    (kind: ShapeKind, x: number, y: number) => {
      const layer = makeShapeLayer(kind, x, y)
      dragBase.current = project
      preview((p) => ({ ...p, layers: [layer, ...p.layers] }))
      setSelectedIds([layer.id])
      setProjectSel(false)
      setShapeTool(null)
      return layer.id
    },
    [project, preview],
  )

  /** Starts a stroke: on the selected drawing layer, or on a new "Drawing" layer (which gets selected). */
  const pencilStart = useCallback(
    (x: number, y: number, quickErase = false, shift = false) => {
      const only = selection.length === 1 ? project.layers.find((l) => l.id === selection[0]) : undefined
      const target = canDrawOn(only) ? only : undefined
      const erase = quickErase || tool === 'eraser'
      // Erasing only ever touches the selected drawing; with none there is nothing to do.
      if (erase && !target) return false
      // Right-click while drawing erases with the pencil's width.
      const brush = tool === 'eraser' ? { ...pencil, width: eraser.size } : pencil
      const base = target ?? makeDrawingLayer()
      const e = lastEnd.current
      // Shift+click continues from where the last stroke on this drawing ended.
      const origin = shift && target && e?.id === target.id ? { x: e.x, y: e.y } : { x, y }
      const next = strokeLayer(base, origin, { x, y }, brush, undefined, erase)
      if (target) preview((p) => ({ ...p, layers: p.layers.map((l) => (l.id === next.id ? next : l)) }))
      else {
        preview((p) => ({ ...p, layers: [next, ...p.layers] }))
        setSelectedIds([next.id])
        setProjectSel(false)
      }
      stroke.current = { layer: next, before: target, last: { x, y }, erase, width: brush.width, base, origin }
      lastEnd.current = { id: next.id, x, y }
    },
    [project.layers, selection, pencil, eraser.size, tool, preview],
  )
  const pencilMove = useCallback(
    (x: number, y: number, shift = false) => {
      const s = stroke.current
      if (!s || (s.last.x === x && s.last.y === y)) return
      // Holding Shift: a straight line from where the stroke began (redrawn from the untouched drawing each move).
      const next = shift
        ? strokeLayer(s.base, s.origin, { x, y }, { ...pencil, width: s.width }, undefined, s.erase)
        : strokeLayer(s.layer, s.last, { x, y }, { ...pencil, width: s.width }, s.layer.canvas, s.erase)
      lastEnd.current = { id: next.id, x, y }
      preview((p) => ({ ...p, layers: p.layers.map((l) => (l.id === next.id ? next : l)) }))
      s.layer = next
      s.last = { x, y }
    },
    [pencil, preview],
  )

  /** Bucket fill on the selected drawing, or on a new "Drawing" layer when none is selected: one undo step; nothing when nothing changes. */
  const bucketFill = useCallback(
    (x: number, y: number) => {
      const only = selection.length === 1 ? project.layers.find((l) => l.id === selection[0]) : undefined
      const target = canDrawOn(only) ? only : undefined
      const base = target ?? makeDrawingLayer()
      const r = fillLayer(base, x, y, pencil.color, project.width, project.height)
      if (!r) return
      const filled = r.layer
      if (!target) {
        // Nothing to fill on yet: the new drawing gets everything the canvas allows.
        if (!filled) return
        commit((p) => ({ ...p, layers: [filled, ...p.layers] }))
        setSelectedIds([filled.id])
        setProjectSel(false)
        return
      }
      commit((p) => ({ ...p, layers: filled ? p.layers.map((l) => (l.id === base.id ? filled : l)) : p.layers.filter((l) => l.id !== base.id) }))
      if (!filled) setSelectedIds((ids) => ids.filter((id) => id !== base.id))
    },
    [project.layers, project.width, project.height, selection, pencil.color, commit],
  )

  const editText = useCallback(
    (id: number) => {
      textEdit.current = { id, base: project, isNew: false }
      setSelectedIds([id])
      setSelectAllOnEdit(true)
      setEditingId(id)
    },
    [project],
  )

  const changeText = useCallback(
    (id: number, content: string) =>
      preview((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? withText(l, content) : l)) })),
    [preview],
  )

  const endTextEdit = useCallback(() => {
    const te = textEdit.current
    if (!te) return
    textEdit.current = null
    setEditingId(null)
    const cur = project.layers.find((l) => l.id === te.id)
    if (!cur?.text) return
    // Name a still-unnamed text layer after what was typed (first line, truncated).
    const typed = cur.text.content.trim().split('\n')[0]
    if (cur.name === 'Text' && typed) {
      const name = typed.length > NAME_MAX ? `${typed.slice(0, NAME_MAX).trimEnd()}…` : typed
      preview((p) => ({ ...p, layers: p.layers.map((l) => (l.id === te.id ? { ...l, name } : l)) }))
    }
    if (cur.text.content.trim() === '') {
      if (te.isNew) preview(() => te.base) // nothing was typed: as if the layer never existed
      else {
        preview((p) => cleanGroups({ ...p, layers: p.layers.filter((l) => l.id !== te.id) }))
        record(te.base)
      }
    } else if (te.isNew || !sameText(te.base.layers.find((l) => l.id === te.id)?.text, cur.text)) {
      record(te.base)
    }
  }, [project, preview, record])

  /** Applies a formatting shortcut to the text layers selected (or being typed in). False when there are none. */
  const formatText = useCallback(
    (shortcut: TextShortcut) => {
      const targets = rawSelected.filter((l) => l.text)
      if (!targets.length) return false
      const patchFor = textShortcutPatch(shortcut, targets.map((l) => l.text!))
      if (!targets.some((l) => patchFor(l.text!))) return true
      const patch = mapSelected((l) => {
        const change = l.text && patchFor(l.text)
        if (!change) return null
        const { text, canvas, w, h } = withTextProps(l, change)
        return { text, canvas, w, h }
      })
      // While typing, the change is part of the edit's single undo step (recorded when it ends).
      if (textEdit.current) preview(patch)
      else commit(patch)
      return true
    },
    [rawSelected, mapSelected, preview, commit],
  )

  const modalOpen = showNew || importFiles !== null || discard !== null

  const autosave = useAutosave(project, { untouched: project === fresh, dirty, enabled: restored })

  // Latest values for async callbacks.
  const latest = useRef({ project, fresh, dirty })
  useEffect(() => {
    latest.current = { project, fresh, dirty }
  })

  /** Swaps in another project; `unsaved` says whether it still has to be saved to a file. */
  const replaceProject = useCallback(
    (p: Project, opts: { fresh?: boolean; unsaved?: boolean; handle?: FileHandle | null }) => {
      reset(p)
      setSelectedIds([])
      setProjectSel(false)
      setFresh(opts.fresh ? p : null)
      setSaved(opts.unsaved ? null : p)
      fileHandle.current = opts.handle ?? null
    },
    [reset],
  )

  // Bring back the previous session's project (once, at startup) — only if the user hasn't started working.
  useEffect(() => {
    let live = true
    void (async () => {
      const rec = await readAutosave()
      if (rec) {
        try {
          const p = await deserializeProject(rec.json)
          if (live && latest.current.project === latest.current.fresh) replaceProject(p, { unsaved: rec.dirty })
        } catch {
          // an unreadable autosave is simply ignored
        }
      }
      if (live) setRestored(true)
    })()
    return () => {
      live = false
    }
  }, [replaceProject])

  /** Runs `action`, first asking for confirmation if that would lose unsaved changes. */
  const unlessUnsaved = useCallback((what: string, action: () => void) => {
    if (latest.current.dirty) setDiscard({ message: `${what} will discard the unsaved changes to “${latest.current.project.name}”.`, confirm: action })
    else action()
  }, [])

  const saveFile = useCallback(
    async (asNew = false) => {
      const snapshot = latest.current.project
      try {
        const handle = await saveProjectFile(snapshot, fileHandle.current, asNew)
        if (handle === undefined) return // cancelled
        fileHandle.current = handle
        setSaved(snapshot)
      } catch (e) {
        setError(`Couldn't save the project: ${e instanceof Error ? e.message : String(e)}`)
      }
    },
    [],
  )

  const openFile = useCallback(
    async (file: File, handle: FileHandle | null) => {
      try {
        const p = await deserializeProject(await file.text())
        unlessUnsaved(`Opening “${file.name}”`, () => replaceProject(p, { handle }))
      } catch (e) {
        setError(`Couldn't open “${file.name}”: ${e instanceof Error ? e.message : String(e)}`)
      }
    },
    [unlessUnsaved, replaceProject],
  )

  const openProject = useCallback(async () => {
    if (!canPickFiles()) {
      openInput.current?.click()
      return
    }
    try {
      const picked = await pickProjectFile()
      if (picked) await openFile(picked.file, picked.handle)
    } catch (e) {
      setError(`Couldn't open the project: ${e instanceof Error ? e.message : String(e)}`)
    }
  }, [openFile])

  // Leaving with unsaved changes asks the browser to confirm (the autosave doesn't count as saved).
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      // Formatting shortcuts also work while typing on the canvas, but not in other fields or behind a dialog.
      const formatting = modalOpen ? null : textShortcut(e)
      const inOtherField = t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.closest('.text-editor')
      if (formatting && !inOtherField && formatText(formatting)) {
        e.preventDefault()
        return
      }
      // Leave text fields to their native editing (including native undo).
      if (t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return
      if (modalOpen) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && !e.altKey && k === 's') {
        e.preventDefault()
        void saveFile(e.shiftKey)
      } else if (mod && !e.shiftKey && !e.altKey && k === 'o') {
        e.preventDefault()
        void openProject()
      } else if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (mod && k === 'y') {
        e.preventDefault()
        redo()
      } else if (mod && !e.shiftKey && !e.altKey && (k === 'c' || k === 'x')) {
        if (hasSelection) {
          e.preventDefault()
          if (k === 'c') copySelection()
          else cutSelection()
        }
      } else if (mod && !e.shiftKey && !e.altKey && k === 'a') {
        e.preventDefault()
        selectAll()
      } else if (!mod && !e.altKey && k === 't') {
        e.preventDefault()
        startTextTool()
      } else if (!mod && !e.altKey && !e.shiftKey && TOOLS.some((t) => t.hotkey === k)) {
        e.preventDefault()
        chooseTool(TOOLS.find((t) => t.hotkey === k)!.id)
      } else if (!mod && !e.altKey && SHAPE_KEYS[k]) {
        e.preventDefault()
        startShapeTool(SHAPE_KEYS[k])
      } else if (e.key === 'Escape') {
        setTextTool(false)
        setShapeTool(null)
        setTool('select')
      } else if (!mod && (e.key === 'Backspace' || e.key === 'Delete')) {
        if (hasSelection) {
          e.preventDefault()
          deleteSelected()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modalOpen, saveFile, openProject, undo, redo, hasSelection, deleteSelected, selectAll, copySelection, cutSelection, startShapeTool, startTextTool, chooseTool, formatText])

  // The browser's own context menu never shows anywhere in the app.
  useEffect(() => {
    const block = (e: MouseEvent) => e.preventDefault()
    window.addEventListener('contextmenu', block)
    return () => window.removeEventListener('contextmenu', block)
  }, [])

  const canArrange = useMemo(() => {
    const can = (op: ArrangeOp) => selection.length > 0 && arrangeLayers(project, selection, op) !== project
    return { forward: can('forward'), backward: can('backward'), front: can('front'), back: can('back') }
  }, [project, selection])
  const allHidden = hasSelection && rawSelected.every((l) => !l.visible)
  const allLocked = hasSelection && rawSelected.every((l) => l.locked)
  const groupable = canGroup(project, selection)
  const ungroupable = canUngroup(project, selection)

  const menus = useMemo<MenuDef[]>(
    () => [
      {
        label: 'File',
        items: [
          { label: 'New Project…', icon: <IconFilePlus size={14} />, onSelect: () => unlessUnsaved('Starting a new project', () => setShowNew(true)) },
          { label: 'Open…', icon: <IconFolderOpen size={14} />, shortcut: `${MOD}O`, onSelect: () => void openProject() },
          { label: 'Save', icon: <IconDeviceFloppy size={14} />, separator: true, shortcut: `${MOD}S`, onSelect: () => void saveFile() },
          { label: 'Save As…', shortcut: IS_MAC ? '⇧⌘S' : 'Ctrl+Shift+S', onSelect: () => void saveFile(true) },
          {
            label: 'Export',
            separator: true,
            icon: <IconFileExport size={14} />,
            onSelect: () => {
              selectProject()
              setExportFlash((n) => n + 1)
            },
          },
          {
            label: 'Load UV Layout…',
            icon: <IconSquareLetterU size={14} />,
            onSelect: () => uvInput.current?.click(),
          },
        ],
      },
      {
        label: 'Edit',
        items: [
          { label: 'Undo', icon: <IconArrowBackUp size={14} />, shortcut: `${MOD}Z`, disabled: !canUndo, onSelect: undo },
          {
            label: 'Redo',
            icon: <IconArrowForwardUp size={14} />,
            shortcut: IS_MAC ? '⇧⌘Z' : 'Ctrl+Y',
            disabled: !canRedo,
            onSelect: redo,
          },
          {
            label: 'Cut',
            icon: <IconScissors size={14} />,
            separator: true,
            shortcut: `${MOD}X`,
            disabled: !hasSelection,
            onSelect: cutSelection,
          },
          { label: 'Copy', icon: <IconCopy size={14} />, shortcut: `${MOD}C`, disabled: !hasSelection, onSelect: copySelection },
          {
            label: 'Paste',
            icon: <IconClipboard size={14} />,
            shortcut: `${MOD}V`,
            disabled: !hasClipboard,
            onSelect: () => pasteClipboard(),
          },
          {
            label: 'Select All',
            icon: <IconSelectAll size={14} />,
            separator: true,
            shortcut: `${MOD}A`,
            disabled: !view.layers.some((l) => l.visible && !l.locked),
            onSelect: selectAll,
          },
          {
            label: selection.length > 1 ? 'Delete Layers' : 'Delete Layer',
            icon: <IconTrash size={14} />,
            shortcut: IS_MAC ? '⌫' : 'Del',
            disabled: !hasSelection,
            onSelect: deleteSelected,
          },
        ],
      },
      {
        label: 'Insert',
        items: [
          {
            label: 'Image…',
            icon: <IconPhoto size={14} />,
            onSelect: () => imageInput.current?.click(),
          },
          {
            label: 'Text',
            icon: <IconTypography size={14} />,
            shortcut: 'T',
            checked: undefined,
            onSelect: startTextTool,
          },
          {
            label: 'Drawing',
            icon: <IconPencil size={14} />,
            shortcut: toolDef('pencil').hotkey,
            onSelect: () => chooseTool('pencil'),
          },
          {
            label: 'Shapes',
            icon: <IconShape size={14} />,
            submenu: (Object.keys(SHAPE_LABELS) as ShapeKind[]).map((kind) => ({
              label: SHAPE_LABELS[kind],
              icon: SHAPE_ICONS[kind],
              shortcut: SHAPE_HOTKEYS[kind],
              onSelect: () => startShapeTool(kind),
            })),
          },
        ],
      },
      {
        label: 'Arrange',
        items: [
          { label: 'Bring forward', icon: <IconStackForward size={14} />, disabled: !canArrange.forward, onSelect: () => arrangeSelected('forward') },
          { label: 'Bring to front', icon: <IconStackForward size={14} />, disabled: !canArrange.front, onSelect: () => arrangeSelected('front') },
          { label: 'Send backward', icon: <IconStackBackward size={14} />, disabled: !canArrange.backward, onSelect: () => arrangeSelected('backward') },
          { label: 'Send to back', icon: <IconStackBackward size={14} />, disabled: !canArrange.back, onSelect: () => arrangeSelected('back') },
          {
            label: allHidden ? 'Show layer' : 'Hide layer',
            icon: allHidden ? <IconEye size={14} /> : <IconEyeOff size={14} />,
            separator: true,
            disabled: !hasSelection,
            onSelect: () => toggleSelected('visible'),
          },
          {
            label: allLocked ? 'Unlock layer' : 'Lock layer',
            icon: allLocked ? <IconLockOpen size={14} /> : <IconLock size={14} />,
            disabled: !hasSelection,
            onSelect: () => toggleSelected('locked'),
          },
          { label: 'Group', icon: <IconFolderPlus size={14} />, separator: true, disabled: !groupable, onSelect: groupSelected },
          { label: 'Ungroup', icon: <IconFolderOff size={14} />, disabled: !ungroupable, onSelect: ungroupSelected },
        ],
      },
      {
        label: 'View',
        items: [
          { label: 'Rulers', checked: showRulers, onSelect: () => setShowRulers((v) => !v) },
          { label: 'Pixel Grid', checked: showGrid, onSelect: () => setShowGrid((v) => !v) },
          { label: 'Smooth Preview', checked: smoothZoomedOut, onSelect: () => setSmoothZoomedOut((v) => !v) },
          { label: 'Theme: Auto (System)', separator: true, checked: themePref === 'auto', onSelect: () => setTheme('auto') },
          { label: 'Theme: Light', checked: themePref === 'light', onSelect: () => setTheme('light') },
          { label: 'Theme: Dark', checked: themePref === 'dark', onSelect: () => setTheme('dark') },
        ],
      },
    ],
    [canArrange, allHidden, allLocked, groupable, ungroupable, arrangeSelected, toggleSelected, groupSelected, ungroupSelected, showRulers, showGrid, smoothZoomedOut, themePref, setTheme, canUndo, canRedo, undo, redo, selection.length, hasSelection, deleteSelected, selectAll, view.layers, copySelection, cutSelection, pasteClipboard, hasClipboard, startShapeTool, startTextTool, chooseTool, selectProject, unlessUnsaved, openProject, saveFile],
  )

  const addLayers = async (files: File[], load: typeof loadUVLayer, select = false) => {
    const { id, width, height } = project
    const results = await Promise.allSettled(files.map((f) => load(f, width, height)))
    // Files are added in order, so the last one ends up on top.
    const layers = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])).reverse()
    // Ignore the result if the user started a different project while it loaded.
    if (layers.length) {
      if (select && layers[0]) setSelectedIds([layers[0].id])
      // New layers go on top, except UV layouts, which always sit at the very bottom.
      const bottom = layers.every((l) => l.kind === 'uv')
      commit((p) =>
        p.id === id ? { ...p, layers: bottom ? [...p.layers, ...layers] : [...layers, ...p.layers] } : p,
      )
    }
    const failures = results.flatMap((r, i) =>
      r.status === 'rejected'
        ? [`"${files[i].name}": ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`]
        : [],
    )
    if (failures.length) setError(`Couldn't load ${failures.join('; ')}`)
  }

  /** Swaps an image or UV layer's picture; its box, effects and other settings stay as they are. */
  const replaceImage = async (layerId: number, file: File) => {
    const { id, width, height, layers } = project
    const kind = layers.find((l) => l.id === layerId)?.kind
    if (!kind) return
    try {
      const { canvas } = await (kind === 'uv' ? loadUVLayer : loadImageLayer)(file, width, height)
      // Ignore the result if the layer (or the whole project) went away while it loaded.
      commit((p) =>
        p.id === id && p.layers.some((l) => l.id === layerId)
          ? { ...p, layers: p.layers.map((l) => (l.id === layerId ? { ...l, canvas } : l)) }
          : p,
      )
    } catch (e) {
      setError(`Couldn't load "${file.name}": ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const pickFiles = (load: typeof loadUVLayer, select: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = '' // allow re-selecting the same file
    if (files.length) void addLayers(files, load, select)
  }

  // Cmd/Ctrl+V: exact copies of what was copied here, unless the system clipboard has since changed.
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const t = e.target
      if (t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return
      if (modalOpen) return
      e.preventDefault()
      const clip = clipboard.current
      const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      const text = e.clipboardData?.getData('text/plain') ?? ''
      let size: { w: number; h: number } | undefined
      if (image) {
        try {
          const bmp = await createImageBitmap(image)
          size = { w: bmp.width, h: bmp.height }
        } catch {
          // undecodable: judged by text alone
        }
      }
      if (clip && !isExternalPaste(clip, { text, image: size })) pasteClipboard()
      else if (image && size) void addLayers([image], loadImageLayer, true)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  const contextItems = useMemo<MenuItem[]>(() => {
    if (!contextMenu) return []
    const paste: MenuItem = {
      label: 'Paste here',
      icon: <IconClipboard size={14} />,
      shortcut: `${MOD}V`,
      disabled: !hasClipboard,
      onSelect: () => pasteClipboard(contextMenu.at),
    }
    if (!contextMenu.onLayer || !hasSelection) return [paste]
    const hidden = allHidden
    const locked = allLocked
    return [
      { label: 'Cut', icon: <IconScissors size={14} />, shortcut: `${MOD}X`, onSelect: cutSelection },
      { label: 'Copy', icon: <IconCopy size={14} />, shortcut: `${MOD}C`, onSelect: copySelection },
      paste,
      { label: 'Delete', icon: <IconTrash size={14} />, separator: true, shortcut: IS_MAC ? '⌫' : 'Del', onSelect: deleteSelected },
      { label: 'Bring forward', icon: <IconStackForward size={14} />, separator: true, disabled: !canArrange.forward, onSelect: () => arrangeSelected('forward') },
      { label: 'Send backward', icon: <IconStackBackward size={14} />, disabled: !canArrange.backward, onSelect: () => arrangeSelected('backward') },
      { label: 'Group selection', icon: <IconFolderPlus size={14} />, separator: true, disabled: !groupable, onSelect: groupSelected },
      { label: 'Ungroup', icon: <IconFolderOff size={14} />, disabled: !ungroupable, onSelect: ungroupSelected },
      {
        label: locked ? 'Unlock layer' : 'Lock layer',
        icon: locked ? <IconLockOpen size={14} /> : <IconLock size={14} />,
        separator: true,
        onSelect: () => toggleSelected('locked'),
      },
      {
        label: hidden ? 'Show layer' : 'Hide layer',
        icon: hidden ? <IconEye size={14} /> : <IconEyeOff size={14} />,
        onSelect: () => toggleSelected('visible'),
      },
    ]
  }, [contextMenu, hasClipboard, hasSelection, allHidden, allLocked, canArrange, groupable, ungroupable, arrangeSelected, groupSelected, ungroupSelected, pasteClipboard, cutSelection, copySelection, deleteSelected, toggleSelected])

  const onChooseImport = (option: ImportOptionId) => {
    const files = importFiles
    setImportFiles(null)
    if (!files) return
    if (option === 'uv') void addLayers(files, loadUVLayer)
    else if (option === 'image') void addLayers(files, loadImageLayer, true)
  }

  const dragging = useFileDrop(
    useCallback(
      (files: File[]) => {
        const project = files.find(isProjectFile)
        if (project) void openFile(project, null)
        else setImportFiles(files)
      },
      [openFile],
    ),
  )

  return (
    <div className="app">
      <Toolbar menus={menus} status={STATUS_TEXT[autosave]} />
      <div className="workspace">
        <Sidebar project={project} selectedIds={selection} onSelect={select} onToggle={toggleLayer}
          onRenameLayer={renameLayer}
          onRenameProject={renameProject}
          projectSelected={projectSel}
          onSelectProject={selectProject}
          onToggleGroup={toggleGroup}
          openGroups={openGroups}
          onOpenGroupsChange={setOpenGroups}
          onRenameGroup={renameGroup}
          onMoveLayers={moveLayers}
          onMoveGroup={moveGroup}
          onContextMenu={(x, y, id) => openContextMenu(x, y, id, null)}
          onGroupContextMenu={groupContextMenu}
        />
        <Viewport hideOutline={outlineHidden} showGradient={gradientEditing} project={view} selectedIds={selection} keepProportions={keepProportions} editingId={editingId} textTool={textTool} shapeTool={shapeTool} onShapeStart={placeShape} pencilTool={tool === 'pencil' || tool === 'eraser'} eraserTool={tool === 'eraser'} bucketTool={tool === 'bucket'} onBucketFill={bucketFill} eraseSize={tool === 'eraser' ? eraser.size : pencil.width} onPencilStart={pencilStart} onPencilMove={pencilMove} toolbox={<Toolbox tool={tool} onToolChange={chooseTool} pencil={pencil} onPencilChange={changePencil} eraser={eraser} onEraserChange={changeEraser} />} selectAllOnEdit={selectAllOnEdit} onPlaceText={placeText} onEditText={editText} onTextChange={changeText} onTextEnd={endTextEdit} onSelect={select} onExpandGroup={expandGroup} onSelectProject={selectProject} projectSelected={projectSel && !hasSelection} keepProjectProportions={keepProject} onResizeProject={resizeProjectLive} onContextMenu={openContextMenu} onDragStart={onDragStart} onDragLayer={onDragLayer} onDragEnd={onDragEnd} skewEdit={skewEdit} onSkewChange={(k) => setSkewEdit((s) => s && { ...s, ...k })} onSkewEnd={endSkew} distortEdit={distortEdit} onDistortChange={(points) => setDistortEdit((d) => d && { ...d, points })} onDistortEnd={endDistort} cropEdit={cropEdit} onCropChange={(rect) => setCropEdit((c) => c && { ...c, rect })} onCropEnd={() => endCrop(true)} showRulers={showRulers} showGrid={showGrid} smoothZoomedOut={smoothZoomedOut} theme={resolvedTheme} />
        {projectSel && !hasSelection && (
          <ProjectPanel project={project} linked={keepProject} onLinkedChange={setKeepProject}
            onChange={projectChange} onPreview={projectPreview}
            onGestureStart={onDragStart} onGestureEnd={onDragEnd}
            exportFlash={exportFlash} onError={setError} />
        )}
        {hasSelection && <PropertiesPanel layers={selectedLayers} linked={keepProportions} onLinkedChange={setKeepProportions}
            onPreview={previewSelected} onBorderEdit={hideOutlineBriefly} onFillPickerOpen={setGradientEditing} cropping={!!cropEdit} onCrop={() => { endDistort(true); if (cropEdit) endCrop(true); else startCrop() }} onAddCrop={() => { endDistort(true); addCrop() }} skewing={!!skewEdit} onSkew={() => { endDistort(true); if (skewEdit) endSkew(true); else startSkew() }} onAddSkew={() => { endDistort(true); addSkew() }} distorting={!!distortEdit} onDistort={() => { endCrop(true); endSkew(true); if (distortEdit) endDistort(true); else startDistort() }} onAddDistort={() => { endCrop(true); endSkew(true); addDistort() }}
            onGestureStart={onDragStart}
            onGestureEnd={onDragEnd} onChange={updateSelected} onReplaceImage={(id, file) => void replaceImage(id, file)} effectClipboard={effectClipboard} onCopyEffects={setEffectClipboard} />}
      </div>
      <input ref={uvInput} type="file" accept={UV_ACCEPT} multiple hidden onChange={pickFiles(loadUVLayer, false)} />
      <input
        ref={openInput}
        type="file"
        accept={PROJECT_EXT}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void openFile(file, null)
        }}
      />
      <input ref={imageInput} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={pickFiles(loadImageLayer, true)} />
      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}
      {contextMenu && <ContextMenu x={contextMenu.x} y={contextMenu.y} items={contextItems} onClose={closeContextMenu} />}
      {dragging && <div className="drop-overlay">Drop files to import</div>}
      {importFiles && (
        <ImportDialog files={importFiles} onChoose={onChooseImport} onCancel={() => setImportFiles(null)} />
      )}
      {showNew && (
        <NewProjectDialog
          onCancel={() => setShowNew(false)}
          onCreate={(w, h) => {
            replaceProject(createProject(w, h), { fresh: true })
            setShowNew(false)
          }}
        />
      )}
      {discard && (
        <ConfirmDialog
          title="Discard unsaved changes?"
          message={discard.message}
          confirmLabel="Discard changes"
          onConfirm={() => {
            setDiscard(null)
            discard.confirm()
          }}
          onCancel={() => setDiscard(null)}
        />
      )}
    </div>
  )
}
