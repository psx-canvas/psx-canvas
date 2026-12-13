import { describe, expect, it } from 'vitest'
import { smoothPreview } from '../previewScaling'

describe('smoothPreview', () => {
  it('is on only when the texture is shrunk on screen', () => {
    expect(smoothPreview(0.5)).toBe(true)
    expect(smoothPreview(1)).toBe(false)
    expect(smoothPreview(4)).toBe(false)
  })

  it('counts device pixels, not CSS pixels', () => {
    expect(smoothPreview(0.5, 2)).toBe(false)
    expect(smoothPreview(0.4, 2)).toBe(true)
  })
})
