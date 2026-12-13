import { describe, expect, it } from 'vitest'
import { DEFAULT_TEXT, type TextData } from '../textLayer'
import { textShortcut, textShortcutPatch } from '../textShortcuts'

const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({
  key: k,
  code: '',
  metaKey: true,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
})
const text = (patch: Partial<TextData> = {}): TextData => ({ ...DEFAULT_TEXT, ...patch })

describe('textShortcut', () => {
  it('maps ⌘ or Ctrl + B / I', () => {
    expect(textShortcut(key('b'))).toEqual({ type: 'bold' })
    expect(textShortcut(key('i', { metaKey: false, ctrlKey: true }))).toEqual({ type: 'italic' })
  })

  it('maps Shift + L/E/R/J to alignment and Shift + period/comma to size', () => {
    const shift = { shiftKey: true }
    expect(['L', 'E', 'R', 'J'].map((k) => textShortcut(key(k, shift)))).toEqual(
      ['left', 'center', 'right', 'justify'].map((align) => ({ type: 'align', align })),
    )
    expect(textShortcut(key('>', { ...shift, code: 'Period' }))).toEqual({ type: 'size', step: 1 })
    expect(textShortcut(key(',', { ...shift, code: 'Comma' }))).toEqual({ type: 'size', step: -1 })
  })

  it('recognises the size keys by character when no key code is reported', () => {
    expect(textShortcut(key('.', { shiftKey: true }))).toEqual({ type: 'size', step: 1 })
    expect(textShortcut(key('<', { shiftKey: true }))).toEqual({ type: 'size', step: -1 })
  })

  it('ignores unmodified, Alt-modified and unrelated keys', () => {
    expect(textShortcut(key('b', { metaKey: false }))).toBeNull()
    expect(textShortcut(key('b', { altKey: true }))).toBeNull()
    expect(textShortcut(key('b', { shiftKey: true }))).toBeNull()
    expect(textShortcut(key('e'))).toBeNull()
  })
})

describe('textShortcutPatch', () => {
  it('toggles bold while keeping italic', () => {
    const on = text({ fontStyle: 'italic' })
    expect(textShortcutPatch({ type: 'bold' }, [on])(on)).toEqual({ fontStyle: 'bold-italic' })
    const off = text({ fontStyle: 'bold-italic' })
    expect(textShortcutPatch({ type: 'bold' }, [off])(off)).toEqual({ fontStyle: 'italic' })
  })

  it('switches a mixed selection on before switching it off', () => {
    const plain = text()
    const italic = text({ fontStyle: 'italic' })
    const patch = textShortcutPatch({ type: 'italic' }, [plain, italic])
    expect(patch(plain)).toEqual({ fontStyle: 'italic' })
    expect(patch(italic)).toBeNull()
  })

  it('steps each size, never below 1, and reports no change at the limit', () => {
    const down = { type: 'size', step: -1 } as const
    expect(textShortcutPatch(down, [])(text({ fontSize: 12 }))).toEqual({ fontSize: 11 })
    expect(textShortcutPatch(down, [])(text({ fontSize: 1 }))).toBeNull()
  })
})
