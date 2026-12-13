import { describe, expect, it } from 'vitest'
import { DEFAULT_FONT, FONT_STYLES, TEXT_FONTS, cssFont, fontStack } from '../fonts'

describe('fonts', () => {
  it('offers many fonts, unique, including the default', () => {
    expect(TEXT_FONTS.length).toBeGreaterThan(30)
    expect(new Set(TEXT_FONTS.map((f) => f.name)).size).toBe(TEXT_FONTS.length)
    expect(TEXT_FONTS.some((f) => f.name === DEFAULT_FONT)).toBe(true)
  })

  it('every stack ends in a generic family so missing fonts still render', () => {
    for (const f of TEXT_FONTS) expect(f.stack).toMatch(/(sans-serif|serif|monospace|cursive|fantasy)$/)
  })

  it('quotes names and falls back for unknown fonts', () => {
    expect(fontStack('Times New Roman')).toBe('"Times New Roman", serif')
    expect(fontStack('Nope')).toBe('"Nope", sans-serif')
  })

  it('builds the css font shorthand from the style', () => {
    expect(cssFont('regular', 12, 'Arial')).toBe('400 12px "Arial", sans-serif')
    expect(cssFont('bold-italic', 12, 'Arial')).toBe('italic 700 12px "Arial", sans-serif')
    expect(FONT_STYLES.map((s) => s.label)).toEqual(['Regular', 'Italic', 'Bold', 'Bold Italic'])
  })
})
