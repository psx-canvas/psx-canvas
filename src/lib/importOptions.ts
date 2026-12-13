import type { ComponentType } from 'react'
import { IconPhoto, IconSquareLetterU } from '@tabler/icons-react'
import { isImageFile, isUVFile } from './uvLoader'

export type ImportOptionId = 'image' | 'uv'

export interface ImportOption {
  id: ImportOptionId
  label: string
  description?: string
  Icon: ComponentType<{ size?: number; stroke?: number }>
  /** Whether this option can handle the given file. */
  eligible: (file: File) => boolean
}

/** Add new import options here; the Import dialog renders and gates them automatically. */
/** The first option is the default (focused when the dialog opens). */
export const IMPORT_OPTIONS: ImportOption[] = [
  {
    id: 'image',
    label: 'Add Image Layer',
    Icon: IconPhoto,
    eligible: isImageFile,
  },
  {
    id: 'uv',
    label: 'Add UV Layout',
    Icon: IconSquareLetterU,
    eligible: isUVFile,
  },
]
