import { afterEach, describe, expect, it, vi } from 'vitest'
import { keepInView, keepSubmenuInView } from '../keepInView'

const el = (rect: Partial<DOMRect>) => {
  const e = document.createElement('div')
  e.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, ...rect }) as DOMRect
  return e
}

describe('keepInView', () => {
  afterEach(() => vi.restoreAllMocks())

  it('leaves a popup that fits alone', () => {
    const e = el({ left: 100, top: 100, right: 300, bottom: 300 })
    keepInView(e)
    expect(e.style.translate).toBe('')
  })

  it('pulls a popup back from the right and bottom edges', () => {
    const e = el({ left: window.innerWidth - 100, top: window.innerHeight - 50, right: window.innerWidth + 100, bottom: window.innerHeight + 150 })
    keepInView(e)
    expect(e.style.translate).toBe('-104px -154px')
  })

  it('pushes a popup in from the left/top edges', () => {
    const e = el({ left: -20, top: -10, right: 100, bottom: 100 })
    keepInView(e)
    expect(e.style.translate).toBe('24px 14px')
  })

  it('ignores null', () => {
    expect(() => keepInView(null)).not.toThrow()
  })

  it('flips a submenu to the left of its parent when it would overflow right', () => {
    const e = el({ left: window.innerWidth - 50, top: 10, right: window.innerWidth + 110, bottom: 100 })
    keepSubmenuInView(e)
    expect(e.style.right).toBe('100%')
    expect(e.style.left).toBe('auto')
  })
})
