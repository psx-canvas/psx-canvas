import { describe, expect, it } from 'vitest'
import { makeFile } from '../../test/helpers'
import { IMPORT_OPTIONS } from '../importOptions'

describe('IMPORT_OPTIONS', () => {
  it('lists image first (the default), then uv', () => {
    expect(IMPORT_OPTIONS.map((o) => o.id)).toEqual(['image', 'uv'])
  })

  it('has unique ids', () => {
    expect(new Set(IMPORT_OPTIONS.map((o) => o.id)).size).toBe(IMPORT_OPTIONS.length)
  })

  it('image accepts raster and svg files; uv accepts only png/svg', () => {
    const [image, uv] = IMPORT_OPTIONS
    expect(image.eligible(makeFile('a.jpg', 'image/jpeg'))).toBe(true)
    expect(uv.eligible(makeFile('a.jpg', 'image/jpeg'))).toBe(false)
    expect(uv.eligible(makeFile('a.png', 'image/png'))).toBe(true)
    expect(uv.eligible(makeFile('a.svg'))).toBe(true)
    expect(image.eligible(makeFile('a.txt', 'text/plain'))).toBe(false)
  })
})
