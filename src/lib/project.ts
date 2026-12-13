import type { Group, Layer } from './layers'

export interface Project {
  /** Unique per created project; used to reset the view when a new one is made. */
  id: number
  name: string
  width: number
  height: number
  /** Ordered top-to-bottom as shown in the layers panel. */
  layers: Layer[]
  /** Folders; a layer belongs to one via `groupId`. Empty groups never exist. */
  groups: Group[]
  /** Solid fill drawn behind the layers; when off, the canvas is transparent (shown as a checkerboard). */
  background: { enabled: boolean; color: string }
}

export const MIN_SIZE = 1
export const MAX_SIZE = 4096
export const SIZE_PRESETS = [64, 128, 256, 512] as const
export const DEFAULT_SIZE = 512
export const DEFAULT_BACKGROUND = '#ffffff'

let nextId = 1

export function createProject(
  width = DEFAULT_SIZE,
  height = DEFAULT_SIZE,
  name = 'Unnamed project',
): Project {
  return { id: nextId++, name, width, height, layers: [], groups: [], background: { enabled: false, color: DEFAULT_BACKGROUND } }
}

/** Parses a text-input value; returns null if it isn't a valid texture dimension. */
export function parseSize(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null
  const n = Number(value)
  return n >= MIN_SIZE && n <= MAX_SIZE ? n : null
}
