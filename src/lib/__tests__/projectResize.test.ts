import { describe, expect, it } from 'vitest'
import { resizeProject } from '../projectResize'

describe('resizeProject', () => {
  it('right/bottom handles grow without shifting layers', () => {
    expect(resizeProject(100, 50, 1, 0, 20, 99, false)).toEqual({ width: 120, height: 50, shiftX: 0, shiftY: 0 })
    expect(resizeProject(100, 50, 0, 1, 99, -10, false)).toEqual({ width: 100, height: 40, shiftX: 0, shiftY: 0 })
  })
  it('left/top handles grow outward and shift layers by the growth', () => {
    expect(resizeProject(100, 50, -1, 0, -30, 0, false)).toEqual({ width: 130, height: 50, shiftX: 30, shiftY: 0 })
    expect(resizeProject(100, 50, 0, -1, 0, 10, false)).toEqual({ width: 100, height: 40, shiftX: 0, shiftY: -10 })
  })
  it('keeps proportions on edges and corners', () => {
    expect(resizeProject(100, 50, 1, 0, 100, 0, true)).toMatchObject({ width: 200, height: 100 })
    expect(resizeProject(100, 50, 0, 1, 0, 25, true)).toMatchObject({ width: 150, height: 75 })
    expect(resizeProject(100, 50, 1, 1, 10, 50, true)).toMatchObject({ width: 200, height: 100 })
  })
  it('clamps to the allowed range', () => {
    expect(resizeProject(100, 50, 1, 1, -500, -500, false)).toMatchObject({ width: 1, height: 1 })
    expect(resizeProject(100, 50, 1, 0, 9999, 0, false).width).toBe(4096)
  })
})
