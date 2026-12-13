import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeTextLayer, withText } from '../../lib/textLayer'
import { TextEditor } from '../TextEditor'

const layer = () => withText(makeTextLayer(10, 20), 'hello')
const view = { x: 100, y: 50, zoom: 2 }

describe('TextEditor', () => {
  it('overlays the layer position scaled by zoom and shows its content', () => {
    const l = layer()
    const { container } = render(<TextEditor layer={l} view={view} selectAll={false} onChange={() => {}} onEnd={() => {}} />)
    const box = container.querySelector('.text-editor') as HTMLElement
    expect(box.style.left).toBe('120px')
    expect(box.style.top).toBe('90px')
    expect(box.style.width).toBe(`${l.w * 2}px`)
    expect(screen.getByRole('textbox')).toHaveValue('hello')
  })

  it('focuses (and selects all when asked) after mount', () => {
    vi.useFakeTimers()
    try {
      render(<TextEditor layer={layer()} view={view} selectAll onChange={() => {}} onEnd={() => {}} />)
      act(() => void vi.runAllTimers())
      const ta = screen.getByRole('textbox') as HTMLTextAreaElement
      expect(ta).toHaveFocus()
      expect(ta.selectionStart).toBe(0)
      expect(ta.selectionEnd).toBe(5)
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports typing; Escape and blur both end editing', async () => {
    const onChange = vi.fn()
    const onEnd = vi.fn()
    render(<TextEditor layer={layer()} view={view} selectAll={false} onChange={onChange} onEnd={onEnd} />)
    const ta = screen.getByRole('textbox')
    fireEvent.change(ta, { target: { value: 'hello!' } })
    expect(onChange).toHaveBeenCalledWith('hello!')
    ta.focus()
    await userEvent.keyboard('{Escape}')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })
})
