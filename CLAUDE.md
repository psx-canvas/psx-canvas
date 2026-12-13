# PSX Canvas

Browser-based texture editor for PSX-style (low-res) textures. React 19 + TypeScript + Vite; icons from `@tabler/icons-react`. No backend.

## Commands
- `npm run dev` – dev server
- `npm run build` – `tsc -b` + vite build (run this to type-check)
- `npm run lint` – oxlint
- `npm test` – Vitest (run once); `npm run test:watch` while developing

## Architecture (`src/`)
- `App.tsx` – owns all app state: project (with undo history), selection, text-edit state, menus, global shortcuts, import flow. Passes callbacks down; components are mostly presentational.
- `lib/project.ts` – `Project { id, name, width, height, layers }`. `layers` is ordered **top-to-bottom** (index 0 is drawn last/on top).
- `lib/layers.ts` – `Layer` type (kinds: `image`, `uv`, `text`), plus geometry helpers: `drawLayer`, `layerContains` (rotated hit test), `layerExtent`, `resizeLayer` (handle-drag math).
- `lib/history.ts` – `useHistory`: snapshot undo/redo. `commit(fn)` = one undoable step. `preview(fn)` changes state without history; call `record(prevSnapshot)` when a gesture ends (used for drags, sliders, held chevrons, text editing).
- `lib/uvLoader.ts` – loads PNG/SVG/raster files into layers (`loadUVLayer`, `loadImageLayer`).
- `lib/textLayer.ts` – text layers: `renderText` rasterises `layer.text` into `layer.canvas`; `withText` re-renders.
- `lib/projectFile.ts` – `.psxc` format (JSON, versioned): `serializeProject`/`deserializeProject` (image/uv pixels as PNG data URLs; text/shape layers re-rendered; ids re-issued on load), save/open via File System Access API with download fallback.
- `lib/autosaveStore.ts` + `lib/useAutosave.ts` – fallback copy in IndexedDB, restored on startup. Never counts as saving: `App` tracks `saved` (project object last written to a file) and `dirty = project !== saved`; untouched new projects are not autosaved.
- `lib/importOptions.ts` – import dialog actions (order = number-key binding 1, 2, …).
- `lib/gradient.ts` – linear gradients for shape fills (`ShapeData.gradient`; axis end points are fractions of the layer box, stops sorted with ends at 0/1). `ColorField` offers solid/gradient only when given `onGradient`; clipboard text for gradients is `psx-gradient:{json}`. Viewport draws the axis handles (`GradientHandles`) for the selected shape.
- `lib/effectClipboard.ts` – pasting/duplicating effects (crop, skew and distort are one per layer; crop is image-only, skew/distort not for lines). Effects have their own clipboard in `App`; `EffectsSection` offers right-click menus on each effect and on the section header (bulk actions).
- `components/Viewport.tsx` – canvas, zoom/pan, hit-testing, hover/selection outlines, resize handles, drag-to-move, text tool + inline `TextEditor`.
- `components/Sidebar.tsx` (layer list: rename, visibility/lock, drag-reorder), `PropertiesPanel.tsx` (x/y/rotation/w/h/flip/opacity), `Toolbar.tsx` (menu bar), dialogs.

## Conventions and gotchas
- **State is immutable.** Layers are replaced, never mutated (history stores old snapshots). A layer's `canvas` is never drawn into after creation; text edits make a new canvas. The one exception: `strokeLayer` paints into the bitmap of the stroke in progress, so it must call `forgetPng` (`lib/pngCache.ts`).
- Layer transform = `x,y,w,h` (top-left of the unrotated box, display size), `rotation` (deg, clockwise about center), `flipX/flipY`, `opacity` 0–1. `canvas` is the source bitmap scaled to `w×h`; smoothing is off to keep pixels crisp.
- **Locked** layers (UV layouts are locked on import) and **hidden** layers are ignored by canvas clicks. New layers go on top; UV layers go to the very bottom.
- "Keep proportions" is app state per layer kind (on for image/uv, off for text), shared by the panel and canvas handles (Shift inverts it while dragging).
- Selection/highlight color is the single CSS variable `--select` (amber) in `index.css`; `--accent` (blue) is for primary actions. Use `--select` for anything selected/hovered.
- Text selection is disabled app-wide (`user-select: none`) except in inputs/textareas. Global key handlers must ignore events from `INPUT/TEXTAREA/SELECT`.
- Shortcuts: ⌘/Ctrl+Z undo, ⇧⌘Z / Ctrl+Y redo, Backspace/Delete remove layer, `T` text tool, `1`–`4` Toolbox tools (Select/Pencil/Fill/Eraser; number = dropdown order); right-button drag with Pencil/Eraser quick-erases at the pencil width; Shift while drawing = straight line (from the stroke start, or from the last stroke's end on a Shift+click), text formatting (selected text layers, also while typing; `lib/textShortcuts.ts`): ⌘/Ctrl+B bold, +I italic, +Shift+L/E/R/J align, +Shift+>/< size; `/` focus selected layer, `0` fit, `+/-` zoom, Space-drag or middle-drag pans.
- Theme (light/dark/auto) lives in `lib/theme.ts`, CSS variables in `index.css`.

## Testing
Vitest + jsdom + Testing Library (`vitest-canvas-mock` stubs canvas). Config is in `vite.config.ts`; global setup (dialog/PointerEvent/ResizeObserver polyfills) in `src/test/setup.ts`; shared builders (`makeLayer`, `makeFile`, `fakeBitmap`) in `src/test/helpers.ts`.
- **Every new feature or behaviour change must ship with tests, and bug fixes with a regression test.** Don't call a task done until `npm test`, `npm run build` and `npm run lint` all pass.
- Place tests next to the code in a `__tests__/` folder: `lib/__tests__/x.test.ts`, `components/__tests__/X.test.tsx`; cross-component flows (shortcuts, undo, import, menus) go in `src/__tests__/App.test.tsx`.
- Put pure logic in `lib/` and unit-test it there; test components through user-visible behaviour (roles, labels, text) using `userEvent`/`fireEvent`, not implementation details.
- Anything undoable should have a test that undoes it. New layer kinds need a `LAYER_ICONS` entry (already tested) and loader/render tests; new import options need a `IMPORT_OPTIONS` + dialog test; new shortcuts need a key test (and a test that they're ignored inside inputs).
- jsdom gotchas: no `DragEvent` (attach `clientY` with `createEvent` + `Object.defineProperty`), no real image decoding (stub `Image`/`createImageBitmap`, see `uvLoader.test.ts`), element sizes are 0 (spy on `clientWidth`/`clientHeight` and `getBoundingClientRect`, see `Viewport.test.tsx`).
