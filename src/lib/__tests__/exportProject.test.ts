import { describe, expect, it } from 'vitest'
import { buildPdf, buildSvg, clampScale, exportFileName, formatScale, parseScale, renderPreview, renderProject } from '../exportProject'
import { createProject } from '../project'

describe('exportFileName', () => {
  it('uses the project name and format extension', () => {
    expect(exportFileName('Wall', 'png')).toBe('Wall.png')
    expect(exportFileName('Wall', 'jpg')).toBe('Wall.jpg')
  })
  it('replaces invalid characters and falls back when empty', () => {
    expect(exportFileName('a/b:c', 'webp')).toBe('a_b_c.webp')
    expect(exportFileName('  ', 'png')).toBe('texture.png')
  })
})

describe('renderProject', () => {
  it('scales the output size', () => {
    const c = renderProject(createProject(16, 8), 4, 'png')
    expect([c.width, c.height]).toEqual([64, 32])
  })
  it('keeps 1x at project size', () => {
    const c = renderProject(createProject(16, 8), 1, 'png')
    expect([c.width, c.height]).toEqual([16, 8])
  })
})

describe('scale parsing', () => {
  it('parses multipliers', () => {
    expect(parseScale('2x')).toBe(2)
    expect(parseScale(' 0.5 X ')).toBe(0.5)
    expect(parseScale('3')).toBe(3)
    expect(parseScale('abc')).toBeNull()
    expect(parseScale('0')).toBeNull()
  })
  it('clamps to range and output size', () => {
    expect(clampScale(100, 16, 16)).toBe(16)
    expect(clampScale(0, 16, 16)).toBe(0.1)
    expect(clampScale(16, 4096, 4096)).toBe(4)
  })
  it('formats', () => expect(formatScale(2.5)).toBe('2.5x'))
})

describe('svg / pdf', () => {
  it('wraps the image in an svg of the right size', () => {
    const svg = buildSvg(32, 16, 'data:image/png;base64,AAA')
    expect(svg).toContain('width="32" height="16"')
    expect(svg).toContain('href="data:image/png;base64,AAA"')
    expect(svg).toContain('pixelated')
  })
  it('builds a valid-looking pdf, with an alpha mask only when translucent', async () => {
    const opaque = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255])
    const a = new TextDecoder('latin1').decode(await buildPdf(2, 1, opaque))
    expect(a.startsWith('%PDF-1.4')).toBe(true)
    expect(a).toContain('/MediaBox [0 0 2 1]')
    expect(a).not.toContain('/SMask')
    expect(a.trimEnd().endsWith('%%EOF')).toBe(true)
    const clear = new Uint8Array([255, 0, 0, 0, 0, 255, 0, 255])
    expect(new TextDecoder('latin1').decode(await buildPdf(2, 1, clear))).toContain('/SMask 6 0 R')
  })
})

describe('renderPreview', () => {
  it('shrinks big projects to fit the box, keeping aspect ratio', () => {
    const r = renderPreview(createProject(512, 256), 'png', 216, 120)
    expect(r.crisp).toBe(false)
    expect(r.width).toBe(216)
    expect(r.height).toBe(108)
  })
  it('shows small projects at a whole-number zoom', () => {
    const r = renderPreview(createProject(64, 64), 'png', 216, 120)
    expect(r.crisp).toBe(true)
    expect(r.width).toBe(64)
  })
})
