import { afterEach, describe, expect, it } from 'vitest'
import { blockPageZoom } from '../pageZoom'

/** Dispatches on the body (so it bubbles to window) and reports whether the browser default survived. */
const allowed = (event: Event) => document.body.dispatchEvent(event)
const wheel = (ctrlKey: boolean) => new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey, deltaY: 4 })
const gesture = (type: string) => new Event(type, { bubbles: true, cancelable: true })

describe('blockPageZoom', () => {
  let stop = () => {}
  afterEach(() => stop())

  it('cancels pinch zoom anywhere on the page', () => {
    stop = blockPageZoom()
    expect(allowed(wheel(true))).toBe(false)
    expect(allowed(gesture('gesturestart'))).toBe(false)
    expect(allowed(gesture('gesturechange'))).toBe(false)
  })

  it('leaves ordinary scrolling alone', () => {
    stop = blockPageZoom()
    expect(allowed(wheel(false))).toBe(true)
  })

  it('can be removed', () => {
    blockPageZoom()()
    expect(allowed(wheel(true))).toBe(true)
    expect(allowed(gesture('gesturestart'))).toBe(true)
  })
})
