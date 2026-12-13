import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { minorStepFor, niceStep } from '../../lib/rulerSteps'
import { Rulers } from '../Rulers'

describe('niceStep', () => {
  it('picks the smallest 1/2/5×10^n step that is at least minPx on screen', () => {
    expect(niceStep(1, 50)).toBe(50)
    expect(niceStep(1, 51)).toBe(100)
    expect(niceStep(10, 50)).toBe(5)
    expect(niceStep(0.1, 50)).toBe(500)
    expect(niceStep(100, 1)).toBe(1)
  })
})

describe('minorStepFor', () => {
  it('subdivides majors into sensible minors', () => {
    expect(minorStepFor(100)).toBe(20)
    expect(minorStepFor(50)).toBe(10)
    expect(minorStepFor(20)).toBe(10)
    expect(minorStepFor(10)).toBe(2)
    expect(minorStepFor(1)).toBe(1)
  })
})

describe('Rulers', () => {
  it('renders both rulers sized to the viewport', () => {
    const { container } = render(
      <Rulers width={400} height={300} viewX={10} viewY={10} zoom={2} textureWidth={64} textureHeight={64} theme="dark" />,
    )
    const canvases = container.querySelectorAll('canvas')
    expect(canvases.length).toBeGreaterThanOrEqual(2)
  })
})
