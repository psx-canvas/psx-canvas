import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { addStop, gradientFromText, gradientToText, makeGradient, setStopColor, type Gradient } from '../../lib/gradient'
import { ColorField } from '../ColorPicker'

const setup = (value = '#000000') => {
  const p = { onLive: vi.fn(), onCommit: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }
  const view = render(<ColorField value={value} {...p} />)
  return { ...p, view }
}
const open = () => userEvent.click(screen.getByRole('button', { name: 'Text color' }))

describe('ColorField', () => {
  it('opens a popover with hex, RGB and alpha fields matching the colour', async () => {
    setup('#ff8000')
    expect(screen.queryByRole('dialog')).toBeNull()
    await open()
    expect(screen.getByRole('dialog', { name: 'Color picker' })).toBeInTheDocument()
    expect(screen.getByLabelText('Hex')).toHaveValue('ff8000')
    expect(screen.getByLabelText('R')).toHaveValue('255')
    expect(screen.getByLabelText('G')).toHaveValue('128')
    expect(screen.getByLabelText('B')).toHaveValue('0')
    expect(screen.getByLabelText('Alpha')).toHaveValue('100')
    expect(screen.getByRole('button', { name: 'Pick color from screen' })).toBeInTheDocument()
  })

  it('shows alpha from an 8-digit colour', async () => {
    setup('#00000080')
    await open()
    expect(screen.getByLabelText('Alpha')).toHaveValue('50')
    expect(screen.getByLabelText('Hex')).toHaveValue('000000')
  })

  it('typing a hex colour commits it (keeping alpha)', async () => {
    const { onCommit } = setup('#00000080')
    await open()
    await userEvent.type(screen.getByLabelText('Hex'), 'f00{Enter}')
    expect(onCommit).toHaveBeenCalledWith('#ff000080')
  })

  it('invalid hex is ignored', async () => {
    const { onCommit } = setup()
    await open()
    await userEvent.type(screen.getByLabelText('Hex'), 'xyz{Enter}')
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Hex')).toHaveValue('000000')
  })

  it('R, G, B and Alpha fields commit, clamped', async () => {
    const { onCommit } = setup()
    await open()
    await userEvent.type(screen.getByLabelText('R'), '300{Enter}')
    expect(onCommit).toHaveBeenLastCalledWith('#ff0000')
    await userEvent.type(screen.getByLabelText('Alpha'), '50{Enter}')
    expect(onCommit).toHaveBeenLastCalledWith('#00000080')
  })

  it('dragging in the colour area previews live as one gesture', async () => {
    const { onLive, onGestureStart, onGestureEnd } = setup('#ff0000')
    await open()
    const area = screen.getByRole('slider', { name: 'Saturation and brightness' })
    area.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }) as DOMRect
    fireEvent.pointerDown(area, { clientX: 100, clientY: 0, pointerId: 1 })
    expect(onGestureStart).toHaveBeenCalledTimes(1)
    fireEvent.pointerMove(area, { clientX: 100, clientY: 50, pointerId: 1 })
    expect(onLive).toHaveBeenLastCalledWith('#800000')
    fireEvent.pointerUp(area, { pointerId: 1 })
    expect(onGestureEnd).toHaveBeenCalledWith(true)
  })

  it('a drag that changes nothing reports unchanged', async () => {
    const { onLive, onGestureEnd } = setup('#ff0000')
    await open()
    const area = screen.getByRole('slider', { name: 'Saturation and brightness' })
    area.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }) as DOMRect
    fireEvent.pointerDown(area, { clientX: 100, clientY: 0, pointerId: 1 })
    fireEvent.pointerUp(area, { pointerId: 1 })
    expect(onLive).not.toHaveBeenCalled()
    expect(onGestureEnd).toHaveBeenCalledWith(false)
  })

  it('hue and alpha sliders respond to the keyboard', async () => {
    const { onCommit } = setup('#ff0000')
    await open()
    screen.getByRole('slider', { name: 'Hue' }).focus()
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
    expect(onCommit).toHaveBeenLastCalledWith('#ff2a00')
    screen.getByRole('slider', { name: 'Opacity' }).focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(onCommit).toHaveBeenLastCalledWith('#ff2a00fc')
  })

  it('closes on outside click and Escape', async () => {
    setup()
    await open()
    await userEvent.click(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
    await open()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is disabled when asked', () => {
    render(<ColorField value="#000" disabled onLive={vi.fn()} onCommit={vi.fn()} onGestureStart={vi.fn()} onGestureEnd={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Text color' })).toBeDisabled()
  })

  describe('context menu', () => {
    const swatch = () => screen.getByRole('button', { name: 'Text color' })
    const stubClipboard = (text = '') => {
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText, readText: vi.fn().mockResolvedValue(text) } })
      return writeText
    }

    it('Copy color puts the hex on the clipboard', async () => {
      const writeText = stubClipboard()
      setup('#ff8000')
      fireEvent.contextMenu(swatch())
      await userEvent.click(screen.getByRole('menuitem', { name: /Copy color/ }))
      expect(writeText).toHaveBeenCalledWith('#ff8000')
    })

    it('Paste color commits a colour from the clipboard', async () => {
      stubClipboard('#00ff0080')
      const { onCommit } = setup('#000000')
      fireEvent.contextMenu(swatch())
      await userEvent.click(screen.getByRole('menuitem', { name: /Paste color/ }))
      expect(onCommit).toHaveBeenCalledWith('#00ff0080')
    })

    it('Paste color ignores clipboard text that is not a colour', async () => {
      stubClipboard('hello')
      const { onCommit } = setup('#000000')
      fireEvent.contextMenu(swatch())
      await userEvent.click(screen.getByRole('menuitem', { name: /Paste color/ }))
      expect(onCommit).not.toHaveBeenCalled()
    })
  })

  describe('gradient mode', () => {
    const grad = makeGradient('#ff0000')
    const setupG = (gradient: Gradient | null = null, value = '#ff0000') => {
      const p = { onLive: vi.fn(), onCommit: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn(), onGradient: vi.fn() }
      render(<ColorField value={value} gradient={gradient} {...p} />)
      return p
    }

    it('has no fill-type switch without gradient support', async () => {
      setup()
      await open()
      expect(screen.queryByRole('button', { name: 'Linear gradient' })).toBeNull()
    })

    it('shows solid and linear squares; solid is selected by default', async () => {
      setupG()
      await open()
      expect(screen.getByRole('button', { name: 'Solid color' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'Linear gradient' })).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByTestId('gradient-track')).toBeNull()
    })

    it('picking linear gradient starts one from the current colour; solid switches back', async () => {
      const { onGradient } = setupG()
      await open()
      await userEvent.click(screen.getByRole('button', { name: 'Linear gradient' }))
      expect(onGradient).toHaveBeenCalledWith(makeGradient('#ff0000'), false)
    })

    it('with a gradient shows its stops and the picker edits the selected one', async () => {
      const { onGradient, onCommit } = setupG(grad)
      await open()
      expect(screen.getByRole('button', { name: 'Linear gradient' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getAllByRole('button', { name: /Color stop/ })).toHaveLength(2)
      expect(screen.getByLabelText('Hex')).toHaveValue('ff0000')
      await userEvent.click(screen.getByRole('button', { name: 'Color stop 2' }))
      expect(screen.getByLabelText('Hex')).toHaveValue('ffffff')
      await userEvent.type(screen.getByLabelText('Hex'), '00f{Enter}')
      expect(onGradient).toHaveBeenLastCalledWith(setStopColor(grad, 1, '#0000ff'), false)
      expect(onCommit).not.toHaveBeenCalled()
    })

    it('clicking the bar adds a stop and selects it', async () => {
      const { onGradient } = setupG(grad)
      await open()
      const track = screen.getByTestId('gradient-track')
      vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 200, top: 0, height: 20, right: 200, bottom: 20, x: 0, y: 0, toJSON: () => ({}) })
      fireEvent.pointerDown(track, { clientX: 100, button: 0 })
      const g = onGradient.mock.calls[0][0] as Gradient
      expect(g.stops.map((s) => s.pos)).toEqual([0, 0.5, 1])
      expect(screen.getAllByRole('button', { name: /Color stop/ })[1]).toHaveAttribute('aria-pressed', 'true')
    })

    it('dragging a stop moves it as one gesture; an end stop can be slid towards its neighbour', async () => {
      const three = addStop(grad, 0.5).gradient
      const { onGradient, onGestureStart, onGestureEnd } = setupG(three)
      await open()
      const track = screen.getByTestId('gradient-track')
      vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 200, top: 0, height: 20, right: 200, bottom: 20, x: 0, y: 0, toJSON: () => ({}) })
      const [first, mid] = screen.getAllByRole('button', { name: /Color stop/ })
      fireEvent.pointerDown(mid, { button: 0, pointerId: 1 })
      fireEvent.pointerMove(mid, { clientX: 150, pointerId: 1 })
      fireEvent.pointerUp(mid, { pointerId: 1 })
      expect(onGestureStart).toHaveBeenCalledTimes(1)
      expect(onGradient).toHaveBeenCalledWith(expect.objectContaining({ stops: [expect.anything(), expect.objectContaining({ pos: 0.75 }), expect.anything()] }), true)
      expect(onGestureEnd).toHaveBeenCalledWith(true)
      onGradient.mockClear()
      const last = screen.getAllByRole('button', { name: /Color stop/ })[2]
      fireEvent.pointerDown(last, { button: 0, pointerId: 1 })
      fireEvent.pointerMove(last, { clientX: 160, pointerId: 1 })
      fireEvent.pointerUp(last, { pointerId: 1 })
      expect((onGradient.mock.calls[0][0] as Gradient).stops[2].pos).toBe(0.8)
      expect(first).toBeTruthy()
    })

    it('reports when the popover opens and closes', async () => {
      const onOpenChange = vi.fn()
      render(<ColorField value="#000000" gradient={null} onGradient={vi.fn()} onOpenChange={onOpenChange} onLive={vi.fn()} onCommit={vi.fn()} onGestureStart={vi.fn()} onGestureEnd={vi.fn()} />)
      await open()
      expect(onOpenChange).toHaveBeenLastCalledWith(true)
      await userEvent.keyboard('{Escape}')
      expect(onOpenChange).toHaveBeenLastCalledWith(false)
    })

    it('Delete removes the selected middle stop; end stops are kept', async () => {
      const three = addStop(grad, 0.5).gradient
      const { onGradient } = setupG(three)
      await open()
      const stops = screen.getAllByRole('button', { name: /Color stop/ })
      fireEvent.keyDown(stops[0], { key: 'Delete' })
      expect(onGradient).not.toHaveBeenCalled()
      fireEvent.keyDown(stops[1], { key: 'Delete' })
      expect(onGradient).toHaveBeenCalledWith(grad, false)
    })

    it('copy puts the gradient on the clipboard and paste applies a copied gradient or colour', async () => {
      let clip = ''
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void (clip = t), readText: async () => clip } })
      const { onGradient } = setupG(grad)
      fireEvent.contextMenu(screen.getByRole('button', { name: 'Text color' }))
      await userEvent.click(screen.getByRole('menuitem', { name: /Copy gradient/ }))
      expect(gradientFromText(clip)).toEqual(grad)
      fireEvent.contextMenu(screen.getByRole('button', { name: 'Text color' }))
      await userEvent.click(screen.getByRole('menuitem', { name: /Paste gradient/ }))
      expect(onGradient).toHaveBeenLastCalledWith(grad, false)
      clip = '#00ff00'
      fireEvent.contextMenu(screen.getByRole('button', { name: 'Text color' }))
      await userEvent.click(screen.getByRole('menuitem', { name: /Paste gradient/ }))
      expect(onGradient).toHaveBeenLastCalledWith(setStopColor(grad, 0, '#00ff00'), false)
    })

    it('without gradient support a pasted gradient falls back to its first colour', async () => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {}, readText: async () => gradientToText(grad) } })
      const { onCommit } = setup('#000000')
      fireEvent.contextMenu(screen.getByRole('button', { name: 'Text color' }))
      await userEvent.click(screen.getByRole('menuitem', { name: /Paste color/ }))
      expect(onCommit).toHaveBeenCalledWith('#ff0000')
    })

    it('copying a solid colour still copies plain hex', async () => {
      let clip = ''
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void (clip = t), readText: async () => clip } })
      setupG(null, '#123456')
      fireEvent.contextMenu(screen.getByRole('button', { name: 'Text color' }))
      await userEvent.click(screen.getByRole('menuitem', { name: /Copy color/ }))
      expect(clip).toBe('#123456')
    })
  })
})
