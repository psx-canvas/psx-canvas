import { describe, expect, it } from 'vitest'
import { hsvToRgb, parseHex, rgbToHsv, toHex } from '../color'

describe('color', () => {
  it('parses 3/4/6/8 digit hex with or without #', () => {
    expect(parseHex('#f00')).toEqual({ r: 255, g: 0, b: 0, a: 1 })
    expect(parseHex('00ff00')).toEqual({ r: 0, g: 255, b: 0, a: 1 })
    expect(parseHex('#0000ff80')?.a).toBeCloseTo(0.5, 1)
    expect(parseHex('f008')?.a).toBeCloseTo(0.53, 1)
    expect(parseHex('#12')).toBeNull()
    expect(parseHex('zzzzzz')).toBeNull()
  })

  it('formats hex, adding alpha digits only when translucent', () => {
    expect(toHex({ r: 255, g: 0, b: 16, a: 1 })).toBe('#ff0010')
    expect(toHex({ r: 0, g: 0, b: 0, a: 0 })).toBe('#00000000')
    expect(toHex({ r: 300, g: -5, b: 0, a: 1 })).toBe('#ff0000')
  })

  it('converts between RGB and HSV', () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0, a: 1 })).toEqual({ h: 0, s: 1, v: 1 })
    expect(rgbToHsv({ r: 0, g: 0, b: 255, a: 1 }).h).toBe(240)
    expect(rgbToHsv({ r: 0, g: 0, b: 0, a: 1 })).toEqual({ h: 0, s: 0, v: 0 })
    expect(hsvToRgb({ h: 120, s: 1, v: 1 })).toEqual({ r: 0, g: 255, b: 0, a: 1 })
    expect(hsvToRgb({ h: 0, s: 0, v: 0.5 }, 0.5)).toEqual({ r: 128, g: 128, b: 128, a: 0.5 })
    for (const c of [{ r: 12, g: 200, b: 99, a: 1 }, { r: 250, g: 3, b: 77, a: 1 }]) expect(hsvToRgb(rgbToHsv(c))).toEqual(c)
  })
})
