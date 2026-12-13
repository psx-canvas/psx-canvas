<div align="center">

<img src="public/icon-192.png" alt="" width="96" height="96">

# PSX Canvas

**An intuitive editor for digital art, right in your browser.**

Paint pixels, arrange layers, add shapes and text, stack effects and export crisp images.<br>
No account, no server, no upload: everything stays on your computer.

### [Open PSX Canvas →](https://psx-canvas.github.io/)

[![Checks and deploy](https://github.com/psx-canvas/psx-canvas/actions/workflows/deploy.yml/badge.svg)](https://github.com/psx-canvas/psx-canvas/actions/workflows/deploy.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![PRs welcome](https://img.shields.io/badge/PRs-welcome-ff9a14)

[Features](#features) · [What you can make](#what-you-can-make) · [Getting started](#getting-started) · [Shortcuts](#keyboard-shortcuts) · [Contributing](#contributing)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/editor-light.png">
  <img src="docs/screenshots/editor-dark.png" alt="PSX Canvas editing a crate texture, one of many things it can do: the layer list on the left, a UV layout over the artwork in the middle, and layer properties with a dither effect on the right">
</picture>

</div>

## What you can make

- **Pixel art and sprites**, with sharp scaling and a pixel grid.
- **Graphics and compositions** such as posters, icons, stickers and thumbnails, from images, shapes and text.
- **Photo edits and collages**, with non-destructive effects.
- **Game textures**, like the crate above, painted over a UV layout.

## Features

**Layers**
- Image, text, shape, drawing and UV layout layers.
- Move, resize, rotate, flip and set opacity, with snapping guides.
- Rename, reorder, group, hide and lock. Multi-select works as you'd expect.

**Drawing and design tools**
- Pencil, fill and eraser.
- Rectangles, ovals, lines with arrowheads, triangles, stars and polygons.
- Solid or linear gradient fills.
- Text with fonts, alignment and spacing controls.

**Effects**
| Group | Effects |
| --- | --- |
| Color | Hue, saturation, brightness, contrast, grayscale, invert |
| Style | Border, shadow |
| Blur and detail | Blur, sharpen |
| Retro | Pixelate, posterize, dither (ordered or error diffusion), noise |
| Transform | Crop, skew, distort |

**Canvas**
- Size presets from 64 to 512 px, or any custom size.
- Rulers, a pixel grid, and light, dark and system themes.
- Nearest-neighbour scaling, so pixels stay sharp.

**Files**
- Save projects as `.psxc` files and pick up where you left off.
- Export to **PNG, JPG, WebP, SVG or PDF**, scaled up without blurring.
- Drag and drop or paste images straight onto the canvas.
- An autosaved copy in your browser is restored on startup. It is a safety net, not a replacement for saving.

## Getting started

The quickest way is to [use it online](https://psx-canvas.github.io/). To run it yourself, you need [Node.js](https://nodejs.org) 22.22.2+, 24.15+ or 26+.

```bash
git clone https://github.com/psx-canvas/psx-canvas.git
cd psx-canvas
npm install
npm run dev
```

Then open the address Vite prints, usually <http://localhost:5173>.

### Your first piece

1. **File → New Project…** and pick a size.
2. Drop in images, or use the pencil, shapes and text tools.
3. Texturing a 3D model? **File → Load UV Layout…** adds its UV map as a locked guide.
4. Add effects from the properties panel.
5. Choose **File → Export**, pick a format and scale in the panel on the right, and export.

### Hosting it yourself

```bash
npm run build
```

The result in `dist/` is a static site that uses relative paths, so it can be served from any static host or sub-folder.

### Browser support

PSX Canvas runs in modern browsers. Chromium-based ones (Chrome, Edge, Brave) can save back to the same file through the File System Access API. Other browsers download a copy instead.

## Keyboard shortcuts

`⌘` is `Ctrl` on Windows and Linux.

| Action | Shortcut |
| --- | --- |
| Select, pencil, fill, eraser | `1` `2` `3` `4` |
| Rectangle, oval, line | `R` `O` `L` |
| Text | `T` |
| Open, save, save as | `⌘O` `⌘S` `⇧⌘S` |
| Undo, redo | `⌘Z` `⇧⌘Z` (also `Ctrl+Y`) |
| Cut, copy, paste, select all | `⌘X` `⌘C` `⌘V` `⌘A` |
| Delete layer | `Backspace` / `Delete` |
| Zoom in, out, fit | `+` `-` `0` |
| Focus selected layer | `/` |
| Pan | `Space` + drag, or middle-drag |
| Quick erase (pencil tool) | Right-drag |
| Draw a straight line | `Shift` while drawing |
| Toggle "keep proportions" while resizing | `Shift` + drag |
| Move or resize without snapping | `Alt` + drag |

## Contributing

Bug reports, ideas and pull requests are welcome. For a larger change, please [open an issue](https://github.com/psx-canvas/psx-canvas/issues) first so we can agree on the approach.

```bash
npm run dev         # development server
npm test            # run the tests once
npm run test:watch  # run tests while you work
npm run lint        # oxlint
npm run build       # type-check and build
```

Before opening a pull request:

- Add tests with every new feature or behaviour change, and a regression test with every bug fix.
- Make sure `npm test`, `npm run build` and `npm run lint` all pass.

### Project layout

```
src/
├── App.tsx        app state, undo history, menus and shortcuts
├── components/    UI: viewport, panels, toolbar, dialogs
├── lib/           pure logic: layers, effects, file formats, export
└── test/          test setup and shared helpers
```

[CLAUDE.md](CLAUDE.md) describes the architecture and conventions in more detail. It is written for AI coding assistants, but is just as useful to people.

## License

[MIT](LICENSE)

## Credits

Created by [@musa11971](https://github.com/musa11971). Icons by [Tabler Icons](https://tabler.io/icons).

PSX Canvas is an independent project and is not affiliated with or endorsed by Sony. "PlayStation" is a trademark of Sony Interactive Entertainment.
