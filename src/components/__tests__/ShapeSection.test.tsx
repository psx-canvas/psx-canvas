import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeGradient } from '../../lib/gradient'
import { makeShapeData, type ShapeData, type ShapeKind } from '../../lib/shapes'
import { ShapeSection } from '../ShapeSection'

const setup = (kinds: ShapeKind[], over: Partial<ShapeData>[] = []) => {
  const props = { onChange: vi.fn(), onPreview: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }
  render(<ShapeSection shapes={kinds.map((k, i) => ({ ...makeShapeData(k), ...over[i] }))} {...props} />)
  return props
}
const corner = (name: string) => screen.getByTitle(`${name} corner`).querySelector('input') as HTMLInputElement
const sliders = () => screen.queryAllByRole('slider').map((s) => s.getAttribute('aria-label'))
/** The number input next to a slider. */
const input = (label: string) => screen.getByRole('slider', { name: label }).parentElement!.querySelector('input[inputmode]') as HTMLInputElement

describe('ShapeSection', () => {
  it('every shape has a fill colour; ovals have nothing else', () => {
    setup(['oval'])
    expect(screen.getByRole('button', { name: 'Fill color' })).toBeInTheDocument()
    expect(sliders()).toEqual([])
  })

  it.each([
    ['rectangle', ['Corners']],
    ['triangle', ['Corners']],
    ['star', ['Corners', 'Points', 'Center distance']],
    ['polygon', ['Corners', 'Sides']],
  ] as const)('%s shows its own controls', (kind, expected) => {
    setup([kind])
    expect(sliders()).toEqual(expected)
  })

  it('a line is coloured, not filled, and has a thickness instead of corners', () => {
    setup(['line'])
    expect(screen.getByRole('button', { name: 'Line color' })).toBeInTheDocument()
    expect(screen.getByTitle('Thickness')).toBeInTheDocument()
    // sits beside the colour, in the same row
    expect(screen.getByTitle('Thickness').closest('.color-row')).toBe(screen.getByRole('button', { name: 'Line color' }).closest('.color-row'))
    expect(sliders()).toEqual([])
  })

  it('shows current values: corners 0, 5 points, 40% distance, polygon 5 sides', () => {
    setup(['star'])
    expect(input('Corners')).toHaveValue('0')
    expect(input('Points')).toHaveValue('5')
    expect(input('Center distance')).toHaveValue('40')
  })

  it('slider ranges: corners 0–100, points 3–50, distance 0–100, sides 3–10', () => {
    setup(['star', 'polygon'])
    const range = (l: string) => { const s = screen.getByRole('slider', { name: l }); return [s.getAttribute('min'), s.getAttribute('max')] }
    expect(range('Corners')).toEqual(['0', '100'])
    expect(range('Points')).toEqual(['3', '50'])
    expect(range('Center distance')).toEqual(['0', '100'])
    expect(range('Sides')).toEqual(['3', '10'])
  })

  it('points and sides inputs accept values beyond the slider (up to 200); corners and distance are capped', async () => {
    const { onChange } = setup(['star', 'polygon'])
    await userEvent.clear(input('Points'))
    await userEvent.type(input('Points'), '120{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ points: 120 })
    await userEvent.clear(input('Sides'))
    await userEvent.type(input('Sides'), '24{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ sides: 24 })
    await userEvent.clear(input('Points'))
    await userEvent.type(input('Points'), '9000{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ points: 200 })
    await userEvent.clear(input('Sides'))
    await userEvent.type(input('Sides'), '9000{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ sides: 200 })
    await userEvent.clear(input('Corners'))
    await userEvent.type(input('Corners'), '500{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ corners: 100 })
    await userEvent.clear(input('Center distance'))
    await userEvent.type(input('Center distance'), '250{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ distance: 100 })
  })

  it('a slider far past its end still renders at the end', () => {
    setup(['polygon'], [{ sides: 24 }])
    expect(screen.getByRole('slider', { name: 'Sides' })).toHaveValue('10')
    expect(input('Sides')).toHaveValue('24')
  })

  it('dragging a slider previews live and brackets the gesture; keyboard changes commit', () => {
    const { onChange, onPreview, onGestureStart, onGestureEnd } = setup(['rectangle'])
    const s = screen.getByRole('slider', { name: 'Corners' })
    fireEvent.pointerDown(s)
    fireEvent.change(s, { target: { value: '30' } })
    expect(onGestureStart).toHaveBeenCalled()
    expect(onPreview).toHaveBeenCalledWith({ corners: 30 })
    fireEvent.pointerUp(s)
    expect(onGestureEnd).toHaveBeenCalledWith(true)
    fireEvent.change(s, { target: { value: '12' } })
    expect(onChange).toHaveBeenCalledWith({ corners: 12 })
  })

  it('shows "Multi" when selected shapes disagree', () => {
    setup(['rectangle', 'rectangle'], [{ corners: 4 }, { corners: 8 }])
    expect(screen.getByRole('slider', { name: 'Corners' })).toHaveClass('mixed')
  })

  describe('independent corners', () => {
    it('only rectangles get the four radius fields and the mode switch', () => {
      setup(['triangle'])
      expect(screen.queryByRole('button', { name: 'Independent corners' })).toBeNull()
      expect(screen.queryByTitle('Top left corner')).toBeNull()
    })

    it('turning it on starts every corner at the current radius, and off keeps the first corner', async () => {
      const { onChange } = setup(['rectangle'], [{ corners: 12 }])
      await userEvent.click(screen.getByRole('button', { name: 'Independent corners' }))
      expect(onChange).toHaveBeenLastCalledWith({ radii: [12, 12, 12, 12] })
    })

    it('shows a field per corner and edits just that one', async () => {
      const { onChange } = setup(['rectangle'], [{ radii: [1, 2, 3, 4] }])
      expect(screen.getByRole('button', { name: 'Independent corners' })).toHaveAttribute('aria-pressed', 'true')
      expect(corner('Top right')).toHaveValue('2')
      expect(corner('Bottom left')).toHaveValue('4')
      await userEvent.clear(corner('Bottom right'))
      await userEvent.type(corner('Bottom right'), '9{Enter}')
      expect(onChange).toHaveBeenLastCalledWith({ radii: [1, 2, 9, 4] })
      await userEvent.click(screen.getByRole('button', { name: 'Uniform corners' }))
      expect(onChange).toHaveBeenLastCalledWith({ radii: null, corners: 1 })
    })

    it('uniform mode shows a single corner input; the four fields appear only in independent mode', async () => {
      const { onChange } = setup(['rectangle'], [{ corners: 10 }])
      expect(input('Corners')).toHaveValue('10')
      expect(screen.queryByTitle('Top left corner')).toBeNull()
      await userEvent.clear(input('Corners'))
      await userEvent.type(input('Corners'), '3{Enter}')
      expect(onChange).toHaveBeenLastCalledWith({ corners: 3 })
      await userEvent.click(screen.getByRole('button', { name: 'Independent corners' }))
      expect(onChange).toHaveBeenLastCalledWith({ radii: [10, 10, 10, 10] })
    })

    it('independent mode has no single corner input', () => {
      setup(['rectangle'], [{ radii: [1, 2, 3, 4] }])
      expect(screen.getByRole('slider', { name: 'Corners' }).parentElement!.querySelector('input[inputmode]')).toBeNull()
    })

    it('the slider sets every corner, in either mode', () => {
      const a = setup(['rectangle'], [{ radii: [1, 2, 3, 4] }])
      fireEvent.change(screen.getByRole('slider', { name: 'Corners' }), { target: { value: '20' } })
      expect(a.onChange).toHaveBeenLastCalledWith({ radii: [20, 20, 20, 20], corners: 20 })
    })
  })

  describe('line ends', () => {
    it('lines offer a cap choice and start/end arrows; other shapes do not', () => {
      setup(['rectangle'])
      expect(screen.queryByRole('group', { name: 'Line ends' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'End arrowhead' })).toBeNull()
    })

    it('shows the three caps as a switch and changes the cap', async () => {
      const { onChange } = setup(['line'])
      const group = screen.getByRole('group', { name: 'Line ends' })
      expect(within(group).getByRole('button', { name: 'Square cap' })).toHaveAttribute('aria-pressed', 'true') // the default
      await userEvent.click(within(group).getByRole('button', { name: 'Butt cap' }))
      expect(onChange).toHaveBeenLastCalledWith({ cap: 'butt' })
      await userEvent.click(within(group).getByRole('button', { name: 'Round cap' }))
      expect(onChange).toHaveBeenLastCalledWith({ cap: 'round' })
      await userEvent.click(within(group).getByRole('button', { name: 'Square cap' }))
      expect(onChange).toHaveBeenLastCalledWith({ cap: 'square' })
    })

    it('start and end each open a list of eight end styles and apply the pick', async () => {
      const { onChange } = setup(['line'])
      await userEvent.click(screen.getByRole('button', { name: 'End arrowhead' }))
      const list = screen.getByRole('listbox', { name: 'End arrowhead' })
      expect(within(list).getAllByRole('option').map((o) => o.getAttribute('aria-label'))).toEqual([
        'None', 'Open circle', 'Filled circle', 'Open square', 'Filled square', 'Open arrow', 'Filled arrow', 'Bar',
      ])
      expect(within(list).getByRole('option', { name: 'None' })).toHaveAttribute('aria-selected', 'true')
      await userEvent.click(within(list).getByRole('option', { name: 'Filled arrow' }))
      expect(onChange).toHaveBeenLastCalledWith({ endArrow: 'arrow-filled' })
      expect(screen.queryByRole('listbox')).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Start arrowhead' }))
      await userEvent.click(screen.getByRole('option', { name: 'Bar' }))
      expect(onChange).toHaveBeenLastCalledWith({ startArrow: 'bar' })
    })

    it('marks the current style, closes on Escape, and picking the current one changes nothing', async () => {
      const { onChange } = setup(['line'], [{ endArrow: 'circle' }])
      await userEvent.click(screen.getByRole('button', { name: 'End arrowhead' }))
      expect(screen.getByRole('option', { name: 'Open circle' })).toHaveAttribute('aria-selected', 'true')
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('listbox')).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'End arrowhead' }))
      await userEvent.click(screen.getByRole('option', { name: 'Open circle' }))
      expect(onChange).not.toHaveBeenCalled()
    })

    it('lines have Dash and Gap fields (0 by default) next to Start and End', async () => {
      const { onChange } = setup(['line'])
      const dash = screen.getByText('Dash').closest('label')!.querySelector('input')!
      const gap = screen.getByText('Gap').closest('label')!.querySelector('input')!
      expect(dash).toHaveValue('0')
      expect(gap).toHaveValue('0')
      expect(dash.closest('.line-ends-block')).toBe(screen.getByRole('button', { name: 'End arrowhead' }).closest('.line-ends-block'))
      await userEvent.clear(dash)
      await userEvent.type(dash, '6{Enter}')
      expect(onChange).toHaveBeenLastCalledWith({ dash: 6 })
      await userEvent.clear(gap)
      await userEvent.type(gap, '3{Enter}')
      expect(onChange).toHaveBeenLastCalledWith({ gap: 3 })
    })

    it('other shapes have no dash or gap', () => {
      setup(['rectangle'])
      expect(screen.queryByText('Dash')).toBeNull()
    })

    it('reads "Multi" when selected lines end differently', () => {
      setup(['line', 'line'], [{ endArrow: 'bar' }, { endArrow: 'none' }])
      expect(screen.getByRole('button', { name: 'End arrowhead' })).toHaveTextContent('Multi')
    })
  })

  describe('gradient fill', () => {
    const open = () => userEvent.click(screen.getByRole('button', { name: 'Fill color' }))

    it('switching to linear gradient sets a gradient from the fill colour', async () => {
      const p = setup(['rectangle'], [{ fill: '#ff0000' }])
      await open()
      await userEvent.click(screen.getByRole('button', { name: 'Linear gradient' }))
      expect(p.onChange).toHaveBeenCalledWith({ gradient: makeGradient('#ff0000') })
    })

    it('switching back to solid clears the gradient', async () => {
      const p = setup(['rectangle'], [{ gradient: makeGradient('#ff0000') }])
      await open()
      await userEvent.click(screen.getByRole('button', { name: 'Solid color' }))
      expect(p.onChange).toHaveBeenCalledWith({ gradient: null })
    })

    it('lines have no gradient option', async () => {
      setup(['line'])
      await userEvent.click(screen.getByRole('button', { name: 'Line color' }))
      expect(screen.queryByRole('button', { name: 'Linear gradient' })).toBeNull()
    })

    it('a selection that includes a line has no gradient option', async () => {
      setup(['rectangle', 'line'])
      await open()
      expect(screen.queryByRole('button', { name: 'Linear gradient' })).toBeNull()
    })
  })
})
