import type { FontStyleId } from './fonts'
import type { TextAlign, TextData } from './textLayer'

export type TextShortcut =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'align'; align: TextAlign }
  | { type: 'size'; step: 1 | -1 }

type KeyInput = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>

const ALIGN_KEYS: Record<string, TextAlign> = { l: 'left', e: 'center', r: 'right', j: 'justify' }

/** The formatting shortcut a key event stands for, if any: ⌘B / ⌘I, ⇧⌘L/E/R/J and ⇧⌘> / ⇧⌘< (Ctrl elsewhere). */
export function textShortcut(e: KeyInput): TextShortcut | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null
  const k = e.key.toLowerCase()
  if (!e.shiftKey) return k === 'b' ? { type: 'bold' } : k === 'i' ? { type: 'italic' } : null
  if (ALIGN_KEYS[k]) return { type: 'align', align: ALIGN_KEYS[k] }
  // Physical key or typed character: with ⌘ held, browsers disagree on whether Shift+. reports "." or ">".
  if (e.code === 'Period' || k === '.' || k === '>') return { type: 'size', step: 1 }
  if (e.code === 'Comma' || k === ',' || k === '<') return { type: 'size', step: -1 }
  return null
}

const styleId = (bold: boolean, italic: boolean): FontStyleId =>
  bold ? (italic ? 'bold-italic' : 'bold') : italic ? 'italic' : 'regular'
const isBold = (s: FontStyleId) => s === 'bold' || s === 'bold-italic'
const isItalic = (s: FontStyleId) => s === 'italic' || s === 'bold-italic'

/**
 * What a shortcut changes on each of the targeted text layers (null = nothing). Bold and italic toggle together:
 * they switch off only when every target already has them, else they switch on for all.
 */
export function textShortcutPatch(
  shortcut: TextShortcut,
  targets: TextData[],
): (t: TextData) => Partial<TextData> | null {
  if (shortcut.type === 'bold') {
    const on = !targets.every((t) => isBold(t.fontStyle))
    return (t) => (isBold(t.fontStyle) === on ? null : { fontStyle: styleId(on, isItalic(t.fontStyle)) })
  }
  if (shortcut.type === 'italic') {
    const on = !targets.every((t) => isItalic(t.fontStyle))
    return (t) => (isItalic(t.fontStyle) === on ? null : { fontStyle: styleId(isBold(t.fontStyle), on) })
  }
  if (shortcut.type === 'align') return (t) => (t.align === shortcut.align ? null : { align: shortcut.align })
  return (t) => {
    const fontSize = Math.max(1, t.fontSize + shortcut.step)
    return fontSize === t.fontSize ? null : { fontSize }
  }
}
