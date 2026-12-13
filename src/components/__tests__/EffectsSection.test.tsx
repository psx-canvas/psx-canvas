import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeEffect, type Effect } from '../../lib/effects'
import { EffectsSection, type EffectsEdit } from '../EffectsSection'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

/** Holds the effect list like the app would, applying every edit. */
function Harness({ initial = [], spy }: { initial?: Effect[]; spy?: (e: Effect[]) => void }) {
  const [list, setList] = useState<Effect[]>(initial)
  const apply = (edit: EffectsEdit) =>
    setList((l) => {
      const n = edit(l)
      spy?.(n)
      return n
    })
  return <EffectsSection effects={list} onChange={apply} onPreview={apply} onGestureStart={() => {}} onGestureEnd={() => {}} />
}

const addEffect = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
  await userEvent.click(screen.getByRole('menuitem', { name }))
}

describe('EffectsSection', () => {
  it('is empty by default with a + button', () => {
    render(<Harness />)
    expect(screen.getByRole('button', { name: 'Add effect' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Blur' })).toBeNull()
  })

  it('groups the effects into titled sections', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    const menu = screen.getByRole('menu')
    expect(within(menu).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Color', 'Transform', 'Blur & detail', 'Style', 'Retro'])
    expect(within(within(menu).getByRole('group', { name: 'Transform' })).getByRole('menuitem', { name: 'Crop' })).toBeInTheDocument()
  })

  it('searches the effect menu: autofocus, gold best match, Enter adds it', async () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    const search = screen.getByPlaceholderText('Search...')
    expect(search).toHaveFocus()
    await userEvent.type(search, 'hue')
    expect(screen.getByRole('menuitem', { name: 'Adjust hue' })).toHaveClass('match')
    expect(document.querySelectorAll('.fx-option.match')).toHaveLength(1)
    await userEvent.keyboard('{Enter}')
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ type: 'hue' })])
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('lists the available effects and adds them, as many as wanted', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Adjust hue', 'Adjust saturation', 'Adjust brightness', 'Adjust contrast', 'Grayscale', 'Invert', 'Replace color', 'Chroma key', 'Crop', 'Skew', 'Distort', 'Blur', 'Sharpen', 'Border', 'Shadow', 'Pixelate', 'Posterize', 'Dither', 'Noise'])
    await userEvent.click(screen.getByRole('menuitem', { name: 'Blur' }))
    expect(screen.queryByRole('menu')).toBeNull()
    await addEffect('Blur')
    await addEffect('Border')
    expect(screen.getAllByRole('group', { name: 'Blur' })).toHaveLength(2)
    expect(screen.getByRole('group', { name: 'Border' })).toBeInTheDocument()
  })

  it('picking Skew starts skew mode instead of adding the effect itself; it is disabled unless skewing is possible', async () => {
    const spy = vi.fn()
    const onAddSkew = vi.fn()
    const props = { effects: [], onChange: spy, onPreview: spy, onGestureStart: () => {}, onGestureEnd: () => {}, onAddSkew }
    const { rerender } = render(<EffectsSection {...props} canSkew />)
    await addEffect('Skew')
    expect(onAddSkew).toHaveBeenCalledTimes(1)
    expect(spy).not.toHaveBeenCalled()
    rerender(<EffectsSection {...props} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    expect(screen.getByRole('menuitem', { name: 'Skew' })).toBeDisabled()
  })

  it('picking Distort starts distort mode; it is offered once and only for a suitable layer', async () => {
    const spy = vi.fn()
    const onAddDistort = vi.fn()
    const onDistort = vi.fn()
    const props = { effects: [], onChange: spy, onPreview: spy, onGestureStart: () => {}, onGestureEnd: () => {}, onAddDistort, onDistort }
    const { rerender } = render(<EffectsSection {...props} canDistort />)
    await addEffect('Distort')
    expect(onAddDistort).toHaveBeenCalledTimes(1)
    expect(spy).not.toHaveBeenCalled()
    rerender(<EffectsSection {...props} effects={[makeEffect('distort')]} canDistort />)
    await userEvent.click(screen.getByRole('button', { name: 'Distort' }))
    expect(onDistort).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    expect(screen.getByRole('menuitem', { name: 'Distort' })).toBeDisabled()
  })

  it('Skew and Crop can be combined; each is offered only once', async () => {
    const noop = () => {}
    const props = { onChange: noop, onPreview: noop, onGestureStart: noop, onGestureEnd: noop, canSkew: true, canCrop: true }
    render(<EffectsSection {...props} effects={[makeEffect('skew')]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    expect(screen.getByRole('menuitem', { name: 'Skew' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: 'Crop' })).toBeEnabled()
    cleanup()
    render(<EffectsSection {...props} effects={[makeEffect('crop')]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    expect(screen.getByRole('menuitem', { name: 'Skew' })).toBeEnabled()
    expect(screen.getByRole('menuitem', { name: 'Crop' })).toBeDisabled()
  })

  it('a skew effect has a Skew button for skew mode, plus angle sliders when not in it', async () => {
    const spy = vi.fn()
    const onSkew = vi.fn()
    const noop = () => {}
    const { rerender } = render(<EffectsSection effects={[makeEffect('skew')]} onChange={spy} onPreview={spy} onGestureStart={noop} onGestureEnd={noop} onSkew={onSkew} />)
    await userEvent.click(screen.getByRole('button', { name: 'Skew' }))
    expect(onSkew).toHaveBeenCalledTimes(1)
    fireEvent.change(screen.getByRole('slider', { name: 'Skew vertical' }), { target: { value: '-15' } })
    expect(spy).toHaveBeenCalled()
    rerender(<EffectsSection effects={[makeEffect('skew')]} onChange={spy} onPreview={spy} onGestureStart={noop} onGestureEnd={noop} skewing />)
    expect(screen.getByRole('button', { name: 'Skew' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('slider', { name: 'Skew vertical' })).toBeNull()
  })

  it('closes the menu on Escape', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('blur defaults to gaussian at 50 and can change type and intensity', async () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    await addEffect('Blur')
    expect(screen.getByLabelText('Blur type')).toHaveValue('gaussian')
    expect(screen.getByLabelText('Blur intensity')).toHaveValue('50')
    expect(screen.getByLabelText('Blur intensity').parentElement).not.toHaveClass('centered')
    await userEvent.selectOptions(screen.getByLabelText('Blur type'), 'zoom')
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ mode: 'zoom', amount: 50 })])
    fireEvent.change(screen.getByLabelText('Blur intensity'), { target: { value: '80' } })
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: 80 })])
    const num = within(screen.getByRole('group', { name: 'Blur' })).getByText('%').closest('label')!.querySelector('input')!
    await userEvent.clear(num)
    await userEvent.type(num, '150{Enter}')
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: 100 })])
  })

  it('border exposes colour, position, width, ends, joins and dash/gap', async () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    await addEffect('Border')
    const b = within(screen.getByRole('group', { name: 'Border' }))
    expect(b.getByRole('button', { name: 'Center' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(b.getByRole('button', { name: 'Outside' }))
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ position: 'outside' })])
    await userEvent.click(b.getByRole('button', { name: 'Round end' }))
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ cap: 'round' })])
    await userEvent.click(b.getByRole('button', { name: 'Bevel join' }))
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ join: 'bevel' })])
    expect(b.queryByRole('checkbox', { name: 'Border enabled' })).toBeNull() // hide/show lives on the effect's header
    for (const [label, key, v] of [['Width', 'width', 3], ['Dash', 'dash', 4], ['Gap', 'gap', 2]] as const) {
      const input = b.getByText(label).closest('label')!.querySelector('input')!
      await userEvent.clear(input)
      await userEvent.type(input, `${v}{Enter}`)
      expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ [key]: v })])
    }
    expect(b.getByText('Start').closest('label')!.querySelector('input')).toBeDisabled()
    expect(b.getByLabelText('Border color')).toBeInTheDocument()
  })

  it('shadow has colour, X, Y, blur, spread and an inner/outer switch', async () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    await addEffect('Shadow')
    const g = within(screen.getByRole('group', { name: 'Shadow' }))
    expect(g.getByLabelText('Shadow color')).toBeInTheDocument()
    const val = (l: string) => g.getByText(l).closest('label')!.querySelector('input')!
    expect([val('X'), val('Y'), val('Blur'), val('Spread')].map((i) => i.value)).toEqual(['0', '2', '4', '0'])
    for (const [label, key, v] of [['X', 'x', -3], ['Y', 'y', 5], ['Blur', 'blur', 8], ['Spread', 'spread', 2]] as const) {
      await userEvent.clear(val(label))
      await userEvent.type(val(label), `${v}{Enter}`)
      expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ [key]: v })])
    }
    expect(g.getByRole('button', { name: 'Outer shadow' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(g.getByRole('button', { name: 'Inner shadow' }))
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ inner: true })])
    await userEvent.click(g.getByRole('button', { name: 'Outer shadow' }))
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ inner: false })])
  })

  it('reports border edits (add, change, remove) but not other effects', async () => {
    const onBorderEdit = vi.fn()
    function H() {
      const [list, setList] = useState<Effect[]>([])
      const apply = (edit: EffectsEdit) => setList(edit)
      return <EffectsSection effects={list} onChange={apply} onPreview={apply} onGestureStart={() => {}} onGestureEnd={() => {}} onBorderEdit={onBorderEdit} />
    }
    render(<H />)
    await addEffect('Blur')
    await addEffect('Shadow')
    expect(onBorderEdit).not.toHaveBeenCalled()
    await userEvent.selectOptions(screen.getByLabelText('Blur type'), 'zoom')
    expect(onBorderEdit).not.toHaveBeenCalled()
    await addEffect('Border')
    expect(onBorderEdit).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Outside' }))
    expect(onBorderEdit).toHaveBeenCalledTimes(2)
    await userEvent.click(screen.getByRole('button', { name: 'Remove Border' }))
    expect(onBorderEdit).toHaveBeenCalledTimes(3)
  })

  it('for text, ends, dash and gap are disabled (the border follows the letters)', () => {
    const noop = vi.fn()
    const props = { onChange: noop, onPreview: noop, onGestureStart: noop, onGestureEnd: noop }
    const { rerender } = render(<EffectsSection effects={[makeEffect('border')]} {...props} />)
    const dash = () => screen.getByText('Dash').closest('label')!.querySelector('input')!
    expect(dash()).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Round end' })).toBeEnabled()
    rerender(<EffectsSection effects={[makeEffect('border')]} textOnly {...props} />)
    expect(dash()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Round end' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Round join' })).toBeEnabled()
  })

  it.each([['Adjust hue', 'Hue'], ['Adjust saturation', 'Saturation'], ['Adjust brightness', 'Brightness'], ['Adjust contrast', 'Contrast']])(
    '%s is a -100…100 slider starting at 0',
    async (menuName, label) => {
      const spy = vi.fn()
      render(<Harness spy={spy} />)
      await addEffect(menuName)
      const g = within(screen.getByRole('group', { name: menuName }))
      const slider = g.getByRole('slider', { name: label })
      expect(slider).toHaveAttribute('min', '-100')
      expect(slider).toHaveAttribute('max', '100')
      expect(slider).toHaveValue('0')
      expect(slider.parentElement).toHaveClass('centered')
      fireEvent.change(slider, { target: { value: '2' } }) // snaps to the middle
      expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: 0 })])
      fireEvent.change(slider, { target: { value: '-40' } })
      expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: -40 })])
      const num = g.getByRole('textbox')
      expect(num).toHaveValue('-40')
      await userEvent.clear(num)
      await userEvent.type(num, '250{Enter}')
      expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: 100 })])
      await userEvent.clear(num)
      await userEvent.type(num, '-250{Enter}')
      expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: -100 })])
    },
  )

  it('coalesces live slider previews to one per animation frame and flushes on release', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames[id - 1] = () => {} })
    try {
      const onPreview = vi.fn()
      const onGestureEnd = vi.fn()
      render(<EffectsSection effects={[makeEffect('blur')]} onChange={vi.fn()} onPreview={onPreview} onGestureStart={vi.fn()} onGestureEnd={onGestureEnd} />)
      const slider = screen.getByLabelText('Blur intensity')
      fireEvent.pointerDown(slider)
      for (const v of ['60', '70', '80']) fireEvent.change(slider, { target: { value: v } })
      expect(onPreview).not.toHaveBeenCalled()
      frames.forEach((f) => f(0))
      expect(onPreview).toHaveBeenCalledTimes(1)
      expect(onPreview.mock.calls[0][0]([makeEffect('blur')])).toEqual([expect.objectContaining({ amount: 80 })])
      // A change after the last frame is flushed immediately when the gesture ends.
      fireEvent.change(slider, { target: { value: '90' } })
      expect(onPreview).toHaveBeenCalledTimes(1)
      fireEvent.pointerUp(slider)
      expect(onPreview).toHaveBeenCalledTimes(2)
      expect(onPreview.mock.calls[1][0]([makeEffect('blur')])).toEqual([expect.objectContaining({ amount: 90 })])
      expect(onGestureEnd).toHaveBeenCalledWith(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('an eye button hides and shows an effect, greying its name when hidden', async () => {
    const spy = vi.fn()
    render(<Harness initial={[makeEffect('blur')]} spy={spy} />)
    const item = screen.getByRole('group', { name: 'Blur' })
    expect(item).not.toHaveClass('hidden')
    await userEvent.click(screen.getByRole('button', { name: 'Hide Blur' }))
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ hidden: true })])
    expect(item).toHaveClass('hidden')
    await userEvent.click(screen.getByRole('button', { name: 'Show Blur' }))
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ hidden: false })])
    expect(item).not.toHaveClass('hidden')
  })

  it.each([
    ['Pixelate', 'Pixel size', '4', 1, 64],
    ['Posterize', 'Posterize levels', '4', 2, 32],
    ['Dither', 'Dither levels', '4', 2, 16],
    ['Grayscale', 'Grayscale amount', '100', 0, 100],
    ['Noise', 'Noise amount', '25', 0, 100],
    ['Sharpen', 'Sharpen amount', '50', 0, 100],
  ])('%s has a %s slider with defaults and limits', async (name, label, def, min, max) => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    await addEffect(name)
    const g = within(screen.getByRole('group', { name }))
    const slider = g.getByRole('slider', { name: label })
    expect(slider).toHaveValue(def)
    expect(slider).toHaveAttribute('min', String(min))
    expect(slider).toHaveAttribute('max', String(max))
    expect(slider.parentElement).not.toHaveClass('centered')
    fireEvent.change(slider, { target: { value: String(max) } })
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: max })])
    const num = g.getByRole('textbox')
    await userEvent.clear(num)
    await userEvent.type(num, '999{Enter}')
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: max })])
    await userEvent.clear(num)
    await userEvent.type(num, '-5{Enter}')
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ amount: min })])
  })

  it('dither has a type select; noise has a monochrome toggle; invert has no controls', async () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    await addEffect('Dither')
    await userEvent.selectOptions(screen.getByLabelText('Dither type'), 'diffusion')
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ type: 'dither', mode: 'diffusion' })])
    await addEffect('Noise')
    const noise = within(screen.getByRole('group', { name: 'Noise' }))
    expect(noise.getByRole('checkbox', { name: 'Monochrome' })).toBeChecked()
    await userEvent.click(noise.getByRole('checkbox', { name: 'Monochrome' }))
    expect(spy).toHaveBeenLastCalledWith([expect.anything(), expect.objectContaining({ type: 'noise', mono: false })])
    await addEffect('Invert')
    const invert = within(screen.getByRole('group', { name: 'Invert' }))
    expect(invert.queryByRole('slider')).toBeNull()
    expect(invert.getByRole('button', { name: 'Hide Invert' })).toBeInTheDocument()
  })

  it('removes an effect with its trash button', async () => {
    render(<Harness initial={[makeEffect('blur'), makeEffect('border')]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Remove Blur' }))
    expect(screen.queryByRole('group', { name: 'Blur' })).toBeNull()
    expect(screen.getByRole('group', { name: 'Border' })).toBeInTheDocument()
  })

  it('reorders by dragging the grab handle', () => {
    const spy = vi.fn()
    render(<Harness initial={[makeEffect('blur'), makeEffect('border')]} spy={spy} />)
    const handle = screen.getByRole('button', { name: 'Reorder Blur' })
    const target = screen.getByRole('group', { name: 'Border' })
    fireEvent.dragStart(handle)
    fireEvent.dragOver(target)
    fireEvent.drop(target)
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ type: 'border' }), expect.objectContaining({ type: 'blur' })])
    // Dropping without a drag in progress does nothing.
    spy.mockClear()
    fireEvent(target, createEvent.drop(target))
    expect(spy).not.toHaveBeenCalled()
  })

  it('shows a note instead of the list when the selected layers disagree, but can still add', async () => {
    const onChange = vi.fn()
    render(<EffectsSection effects={null} onChange={onChange} onPreview={vi.fn()} onGestureStart={vi.fn()} onGestureEnd={vi.fn()} />)
    expect(screen.getByText(/different effects/)).toBeInTheDocument()
    await addEffect('Blur')
    const edit = onChange.mock.calls[0][0] as EffectsEdit
    expect(edit([makeEffect('border')])).toHaveLength(2)
  })
})

describe('Replace color and Chroma key', () => {
  const add = (dominantColor?: () => string | null) => {
    const spy = vi.fn()
    let list: Effect[] = []
    const Wrapper = () => {
      const [effects, setEffects] = useState<Effect[]>(list)
      const apply = (edit: EffectsEdit) => {
        list = edit(list)
        setEffects(list)
        spy(list)
      }
      return <EffectsSection effects={effects} onChange={apply} onPreview={apply} onGestureStart={() => {}} onGestureEnd={() => {}} dominantColor={dominantColor} />
    }
    render(<Wrapper />)
    return spy
  }
  const last = (spy: ReturnType<typeof vi.fn>) => spy.mock.lastCall![0][0]

  it('starts from the most common colour, replacing it with transparency', async () => {
    const spy = add(() => '#aa0000')
    await addEffect('Replace color')
    expect(last(spy)).toMatchObject({ type: 'replaceColor', from: '#aa0000', to: '#ffffff00', amount: 10 })
    expect(screen.getByRole('button', { name: 'Color to replace' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replacement color' })).toBeInTheDocument()
  })

  it('falls back to green-screen green', async () => {
    const spy = add(() => null)
    await addEffect('Replace color')
    expect(last(spy).from).toBe('#14ff0e')
  })

  it('sets the range with the slider', async () => {
    const spy = add()
    await addEffect('Replace color')
    fireEvent.change(screen.getByRole('slider', { name: 'Range' }), { target: { value: '35' } })
    expect(last(spy).amount).toBe(35)
  })

  it('makes a picked replacement colour opaque', async () => {
    const spy = add()
    await addEffect('Replace color')
    await userEvent.click(screen.getByRole('button', { name: 'Replacement color' }))
    const hex = screen.getByRole('textbox', { name: 'Hex' })
    await userEvent.clear(hex)
    await userEvent.type(hex, '00ff00{Enter}')
    expect(last(spy).to).toBe('#00ff00')
  })

  it('keys out the most common colour when it is tinted', async () => {
    const spy = add(() => '#1020f0')
    await addEffect('Chroma key')
    expect(last(spy)).toMatchObject({ type: 'chromaKey', color: '#1020f0', amount: 75, softness: 30, spill: true })
    expect(screen.queryByText(/colorful backdrop/)).toBeNull()
  })

  it('keys green when the most common colour has no tint', async () => {
    const spy = add(() => '#ffffff')
    await addEffect('Chroma key')
    expect(last(spy).color).toBe('#14ff0e')
  })

  it('edits range, softness and spill removal', async () => {
    const spy = add()
    await addEffect('Chroma key')
    fireEvent.change(screen.getByRole('slider', { name: 'Range' }), { target: { value: '60' } })
    fireEvent.change(screen.getByRole('slider', { name: 'Softness' }), { target: { value: '5' } })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Remove spill' }))
    expect(last(spy)).toMatchObject({ amount: 60, softness: 5, spill: false })
  })

  it('warns when the key colour cannot be keyed', () => {
    render(<Harness initial={[{ ...makeEffect('chromaKey'), color: '#808080' } as Effect]} />)
    expect(screen.getByText(/colorful backdrop/)).toBeInTheDocument()
  })
})

describe('EffectsSection context menus', () => {
  /** A harness that also holds the effect clipboard. */
  function Clip({ initial = [], spy }: { initial?: Effect[]; spy: (e: Effect[]) => void }) {
    const [list, setList] = useState<Effect[]>(initial)
    const [clip, setClip] = useState<Effect[] | null>(null)
    const apply = (edit: EffectsEdit) =>
      setList((l) => {
        const n = edit(l)
        spy(n)
        return n
      })
    return <EffectsSection effects={list} clipboard={clip} onCopy={setClip} onChange={apply} onPreview={apply} onGestureStart={() => {}} onGestureEnd={() => {}} />
  }

  const setup = (...types: Parameters<typeof makeEffect>[0][]) => {
    let last: Effect[] = []
    render(<Clip initial={types.map(makeEffect)} spy={(e) => (last = e)} />)
    return () => last.map((e) => (e.hidden ? `${e.type}(hidden)` : e.type))
  }
  const onEffect = (name: string) => fireEvent.contextMenu(screen.getAllByRole('group', { name })[0])
  const onHeader = () => fireEvent.contextMenu(screen.getByRole('button', { name: 'Effects section' }))
  const pick = (name: string) => userEvent.click(screen.getByRole('menuitem', { name }))

  it('copies and pastes one effect after the one clicked', async () => {
    const list = setup('blur', 'noise')
    onEffect('Blur')
    expect(screen.getByRole('menuitem', { name: 'Paste' })).toBeDisabled()
    await pick('Copy')
    onEffect('Blur')
    await pick('Paste')
    expect(list()).toEqual(['blur', 'blur', 'noise'])
  })

  it('cuts, duplicates, hides and deletes a single effect', async () => {
    const list = setup('blur', 'noise')
    onEffect('Blur')
    await pick('Duplicate')
    expect(list()).toEqual(['blur', 'blur', 'noise'])
    onEffect('Noise')
    await pick('Cut')
    expect(list()).toEqual(['blur', 'blur'])
    onEffect('Blur')
    await pick('Hide')
    expect(list()).toEqual(['blur(hidden)', 'blur'])
    onEffect('Blur')
    await pick('Delete')
    expect(list()).toEqual(['blur'])
    onEffect('Blur')
    await pick('Paste')
    expect(list()).toEqual(['blur', 'noise'])
  })

  it('cannot duplicate crop, skew or distort', () => {
    setup('skew')
    onEffect('Skew')
    expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toBeDisabled()
  })

  it('bulk copies, hides, deletes and pastes from the header', async () => {
    const list = setup('blur', 'noise')
    onHeader()
    await pick('Copy all effects')
    onHeader()
    await pick('Hide all effects')
    expect(list()).toEqual(['blur(hidden)', 'noise(hidden)'])
    onHeader()
    await pick('Show all effects')
    expect(list()).toEqual(['blur', 'noise'])
    onHeader()
    await pick('Delete all effects')
    expect(list()).toEqual([])
    onHeader()
    expect(screen.getByRole('menuitem', { name: 'Copy all effects' })).toBeDisabled()
    await pick('Paste effects')
    expect(list()).toEqual(['blur', 'noise'])
    onHeader()
    await pick('Cut all effects')
    expect(list()).toEqual([])
  })

  it('pasting from the header opens a collapsed section', async () => {
    setup('blur')
    onHeader()
    await pick('Copy all effects')
    await userEvent.click(screen.getByRole('button', { name: 'Effects section' }))
    onHeader()
    await pick('Paste effects')
    expect(screen.getAllByRole('group', { name: 'Blur' })).toHaveLength(2)
  })

  it('leaves the colour swatch its own menu', () => {
    setup('border')
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Border color' }))
    expect(screen.getByRole('menuitem', { name: 'Copy color' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Duplicate' })).toBeNull()
  })
})
