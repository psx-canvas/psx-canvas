import { IconBucketDroplet, IconEraser, IconPencil, IconPointer } from '@tabler/icons-react'
import type { ComponentType } from 'react'

export type ToolId = 'select' | 'pencil' | 'eraser' | 'bucket'

export interface ToolDef {
  id: ToolId
  label: string
  icon: ComponentType<{ size?: number; stroke?: number }>
  /** Number key that switches to the tool (its position in the dropdown). */
  hotkey: string
}

/** Every tool offered in the Toolbox, in dropdown order. The first is the default. */
export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', icon: IconPointer, hotkey: '1' },
  { id: 'pencil', label: 'Pencil', icon: IconPencil, hotkey: '2' },
  { id: 'bucket', label: 'Fill', icon: IconBucketDroplet, hotkey: '3' },
  { id: 'eraser', label: 'Eraser', icon: IconEraser, hotkey: '4' },
]

export const DEFAULT_TOOL: ToolId = 'select'

export const toolDef = (id: ToolId): ToolDef => TOOLS.find((t) => t.id === id) ?? TOOLS[0]
