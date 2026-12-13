import { newLayerId, type Layer } from '../lib/layers'

/** Builds a layer with sensible defaults for tests. */
export function makeLayer(patch: Partial<Layer> = {}): Layer {
  const canvas = document.createElement('canvas')
  canvas.width = patch.w ?? 10
  canvas.height = patch.h ?? 10
  return {
    id: newLayerId(),
    name: 'Layer',
    kind: 'image',
    canvas,
    x: 0,
    y: 0,
    w: 10,
    h: 10,
    rotation: 0,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    ...patch,
  }
}

export function makeFile(name: string, type = '', content = 'x'): File {
  return new File([content], name, { type })
}

/** A stand-in ImageBitmap (from vitest-canvas-mock) of the given size. */
export function fakeBitmap(w: number, h: number): ImageBitmap {
  const Ctor = ImageBitmap as unknown as new (w: number, h: number) => ImageBitmap
  return new Ctor(w, h)
}
