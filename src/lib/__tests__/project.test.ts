import { describe, expect, it } from 'vitest'
import { DEFAULT_SIZE, MAX_SIZE, createProject, parseSize } from '../project'

describe('createProject', () => {
  it('defaults to an empty 512×512 unnamed project', () => {
    const p = createProject()
    expect(p).toMatchObject({ width: DEFAULT_SIZE, height: DEFAULT_SIZE, name: 'Unnamed project', layers: [] })
  })

  it('starts with the background off and white', () => {
    expect(createProject().background).toEqual({ enabled: false, color: '#ffffff' })
  })

  it('uses the given size and gives each project a unique id', () => {
    const a = createProject(64, 128)
    const b = createProject()
    expect(a.width).toBe(64)
    expect(a.height).toBe(128)
    expect(a.id).not.toBe(b.id)
  })
})

describe('parseSize', () => {
  it('accepts whole numbers within range (trimming whitespace)', () => {
    expect(parseSize('64')).toBe(64)
    expect(parseSize(' 256 ')).toBe(256)
    expect(parseSize('1')).toBe(1)
    expect(parseSize(String(MAX_SIZE))).toBe(MAX_SIZE)
  })

  it.each(['', '0', '-5', '1.5', 'abc', '12px', String(MAX_SIZE + 1)])('rejects %j', (v) => {
    expect(parseSize(v)).toBeNull()
  })
})
