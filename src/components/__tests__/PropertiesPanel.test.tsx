import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeLayer } from '../../test/helpers'
import type { Layer, LayerPatch } from '../../lib/layers'
import { PropertiesPanel } from '../PropertiesPanel'
import { makeEffect, withCrop } from '../../lib/effects'
import { makeShapeLayer } from '../../lib/shapes'
import { makeTextLayer, withText } from '../../lib/textLayer'

/**
 * Wraps a mock so per-layer patch functions are resolved against the given layers: the mock records the plain
 * patch for a single layer, or an array of per-layer patches (null = skipped) for several.
 */
const resolving = (mock: (v: unknown) => void, layers: Layer[]) => (p: LayerPatch) => {
  const own = (l: Layer) => (typeof p === 'function' ? p(l) : p)
  mock(layers.length === 1 ? own(layers[0]) : layers.map(own))
}

const setup = (patch: Partial<Layer> = {}, linked = false) => {
  const layer = makeLayer({ name: 'Brick', x: 5, y: 6, w: 40, h: 20, rotation: 15, opacity: 0.5, ...patch })
  const props = {
    onLinkedChange: vi.fn(),
    onChange: vi.fn(),
    onPreview: vi.fn(),
    onGestureStart: vi.fn(),
    onGestureEnd: vi.fn(),
  }
  render(<PropertiesPanel layers={[layer]} linked={linked} {...props} onChange={resolving(props.onChange, [layer])} onPreview={resolving(props.onPreview, [layer])} />)
  return props
}

const field = (label: string) => screen.getByText(label).closest('label')!.querySelector('input')!

describe('PropertiesPanel', () => {
  it('shows the layer name and values', () => {
    setup()
    expect(screen.getByText('Brick')).toBeInTheDocument()
    expect(field('X')).toHaveValue('5')
    expect(field('Y')).toHaveValue('6')
    expect(field('°')).toHaveValue('15')
    expect(field('W')).toHaveValue('40')
    expect(field('H')).toHaveValue('20')
    expect(field('%')).toHaveValue('50')
    expect(screen.getByRole('slider', { name: 'Opacity' })).toHaveValue('50')
  })

  it('Enter commits a typed value', async () => {
    const { onChange } = setup()
    await userEvent.type(field('X'), '12{Enter}') // select-on-focus replaces the text
    expect(onChange).toHaveBeenCalledWith({ x: 12 })
  })

  it('Escape reverts, blank/invalid input is ignored', async () => {
    const { onChange } = setup()
    await userEvent.type(field('X'), '99{Escape}')
    expect(onChange).not.toHaveBeenCalled()
    expect(field('X')).toHaveValue('5')
    await userEvent.type(field('Y'), 'abc{Enter}')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('arrow keys step by 1, shift by 10', async () => {
    const { onChange } = setup()
    await userEvent.click(field('X'))
    await userEvent.keyboard('{ArrowUp}')
    expect(onChange).toHaveBeenLastCalledWith({ x: 6 })
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(onChange).toHaveBeenLastCalledWith({ x: -5 })
  })

  it('clamps width to ≥1 and opacity to 0–100', async () => {
    const { onChange } = setup()
    await userEvent.type(field('W'), '-4{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ w: 1 })
    await userEvent.type(field('%'), '250{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ opacity: 1 })
  })

  it('rounds rotation to 2 decimals', async () => {
    const { onChange } = setup()
    await userEvent.type(field('°'), '10.12345{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ rotation: 10.12 })
  })

  it('keeps proportions when linked, editing the other dimension', async () => {
    const { onChange } = setup({}, true)
    await userEvent.type(field('W'), '80{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ w: 80, h: 40 })
    await userEvent.type(field('H'), '10{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ h: 10, w: 20 })
  })

  it('unlinked width/height are independent', async () => {
    const { onChange } = setup({}, false)
    await userEvent.type(field('W'), '80{Enter}')
    expect(onChange).toHaveBeenLastCalledWith({ w: 80 })
  })

  it('proportion lock button toggles the shared setting', async () => {
    const { onLinkedChange } = setup({}, true)
    const btn = screen.getByRole('button', { name: 'Keep proportions' })
    expect(btn).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(btn)
    expect(onLinkedChange).toHaveBeenCalledWith(false)
  })

  it('flip buttons toggle flipX / flipY', async () => {
    const { onChange } = setup({ flipX: true })
    expect(screen.getByTitle('Mirror horizontally')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByTitle('Mirror horizontally'))
    expect(onChange).toHaveBeenLastCalledWith({ flipX: false })
    await userEvent.click(screen.getByTitle('Mirror vertically'))
    expect(onChange).toHaveBeenLastCalledWith({ flipY: true })
  })

  it('opacity slider: keyboard changes commit; a pointer drag previews then ends one gesture', () => {
    const { onChange, onPreview, onGestureStart, onGestureEnd } = setup()
    const slider = screen.getByRole('slider', { name: 'Opacity' })
    fireEvent.change(slider, { target: { value: '70' } })
    expect(onChange).toHaveBeenCalledWith({ opacity: 0.7 })

    fireEvent.pointerDown(slider)
    expect(onGestureStart).toHaveBeenCalled()
    fireEvent.change(slider, { target: { value: '20' } })
    expect(onPreview).toHaveBeenCalledWith({ opacity: 0.2 })
    fireEvent.pointerUp(slider)
    expect(onGestureEnd).toHaveBeenCalledWith(true)
  })

  it('a slider gesture with no change reports changed=false', () => {
    const { onGestureEnd } = setup()
    const slider = screen.getByRole('slider', { name: 'Opacity' })
    fireEvent.pointerDown(slider)
    fireEvent.pointerUp(slider)
    expect(onGestureEnd).toHaveBeenCalledWith(false)
  })

  it('chevrons step once on press as a live gesture', () => {
    const { onPreview, onGestureStart, onGestureEnd } = setup()
    fireEvent.pointerDown(screen.getAllByRole('button', { name: 'Increase X' })[0])
    expect(onGestureStart).toHaveBeenCalled()
    expect(onPreview).toHaveBeenCalledWith({ x: 6 })
    fireEvent.pointerUp(screen.getAllByRole('button', { name: 'Increase X' })[0])
    expect(onGestureEnd).toHaveBeenCalledWith(true)
  })

  it('holding a chevron repeats after a delay', () => {
    vi.useFakeTimers()
    try {
      const { onPreview } = setup()
      const up = screen.getByRole('button', { name: 'Increase X' })
      fireEvent.pointerDown(up)
      vi.advanceTimersByTime(400 + 50 * 3)
      expect(onPreview.mock.calls.length).toBeGreaterThanOrEqual(4)
      fireEvent.pointerUp(up)
      const n = onPreview.mock.calls.length
      vi.advanceTimersByTime(500)
      expect(onPreview.mock.calls.length).toBe(n)
    } finally {
      vi.useRealTimers()
    }
  })

  it('locked layers stay editable here (locking only guards the canvas)', async () => {
    const { onChange } = setup({ locked: true })
    expect(field('X')).toBeEnabled()
    expect(screen.getByRole('slider', { name: 'Opacity' })).toBeEnabled()
    expect(screen.getByTitle('Mirror horizontally')).toBeEnabled()
    expect(screen.queryByText(/Layer is locked/)).toBeNull()
    await userEvent.click(screen.getByTitle('Mirror horizontally'))
    expect(onChange).toHaveBeenCalled()
  })
})

describe('Text section', () => {
  const textSetup = (over: Partial<NonNullable<Layer['text']>> = {}, patch: Partial<Layer> = {}) => {
    const base = withText(makeTextLayer(0, 0), 'hello')
    return setup({ ...base, ...patch, text: { ...base.text!, ...over } })
  }
  const lastPatch = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0]

  it('only shows for text layers', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Text section' })).not.toBeInTheDocument()
  })

  it('shows the layer’s text settings', () => {
    textSetup({ fontSize: 24, paragraphSpacing: 3 })
    expect(screen.getByRole('button', { name: 'Font' })).toHaveTextContent('Helvetica')
    expect(screen.getByRole('combobox', { name: 'Font style' })).toHaveValue('regular')
    expect(screen.getByLabelText('Size')).toHaveValue('24')
    expect(screen.getByLabelText('Paragraph')).toHaveValue('3')
    expect(screen.getByLabelText('Line')).toHaveValue('auto')
    expect(screen.getByRole('button', { name: 'Auto width' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Align left' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('changing font, style and colour commits a re-rendered layer', async () => {
    const { onChange } = textSetup()
    await userEvent.click(screen.getByRole('button', { name: 'Font' }))
    await userEvent.click(screen.getByRole('option', { name: 'Georgia' }))
    expect(lastPatch(onChange).text.fontFamily).toBe('Georgia')
    expect(lastPatch(onChange).canvas).toBeDefined()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Font style' }), 'bold')
    expect(lastPatch(onChange).text.fontStyle).toBe('bold')
    await userEvent.click(screen.getByRole('button', { name: 'Text color' }))
    await userEvent.type(screen.getByLabelText('Hex'), 'ff0000{Enter}')
    expect(lastPatch(onChange).text.color).toBe('#ff0000')
  })

  it('number fields commit; Line can go back to auto', async () => {
    const { onChange } = textSetup({ lineHeight: 20 })
    await userEvent.type(screen.getByLabelText('Size'), '30{Enter}')
    expect(lastPatch(onChange).text.fontSize).toBe(30)
    await userEvent.type(screen.getByLabelText('Character'), '2{Enter}')
    expect(lastPatch(onChange).text.letterSpacing).toBe(2)
    await userEvent.type(screen.getByLabelText('Line'), '{Backspace}{Enter}')
    expect(lastPatch(onChange).text.lineHeight).toBeNull()
    await userEvent.type(screen.getByLabelText('Paragraph'), '4{Enter}')
    expect(lastPatch(onChange).text.paragraphSpacing).toBe(4)
  })

  it('alignment and sizing buttons; vertical align only in fixed mode', async () => {
    const { onChange } = textSetup()
    await userEvent.click(screen.getByRole('button', { name: 'Align center' }))
    expect(lastPatch(onChange).text.align).toBe('center')
    await userEvent.click(screen.getByRole('button', { name: 'Justify' }))
    expect(lastPatch(onChange).text.align).toBe('justify')
    await userEvent.click(screen.getByRole('button', { name: 'Auto height' }))
    expect(lastPatch(onChange).text.sizing).toBe('auto-height')
    expect(screen.getByRole('button', { name: 'Align middle' })).toBeDisabled()
  })

  it('vertical alignment works when fixed', async () => {
    const { onChange } = textSetup({ sizing: 'fixed' })
    await userEvent.click(screen.getByRole('button', { name: 'Align bottom' }))
    expect(lastPatch(onChange).text.verticalAlign).toBe('bottom')
  })

  it('stays enabled on locked layers and collapses (remembered for all text layers)', async () => {
    const first = textSetup({}, { locked: true })
    expect(screen.getByRole('button', { name: 'Font' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Justify' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Text section' }))
    expect(screen.queryByRole('button', { name: 'Font' })).not.toBeInTheDocument()
    void first
    cleanup()
    textSetup()
    expect(screen.queryByRole('button', { name: 'Font' })).not.toBeInTheDocument()
  })
})

describe('captioned number fields', () => {
  it('keep the spin buttons inside the input box, with the caption outside it', () => {
    const base = withText(makeTextLayer(0, 0), 'hi')
    setup(base)
    const input = screen.getByLabelText('Size')
    const box = input.closest('.num-box')!
    expect(box.querySelector('.num-spin')).not.toBeNull()
    expect(box.querySelector('.num-caption')).toBeNull()
    expect(screen.getByText('Size')).toHaveClass('num-caption')
  })

  describe('effects', () => {
    it('always shows an Effects section, last, for every layer kind', () => {
      for (const kind of ['image', 'uv', 'text'] as const) {
        cleanup()
        setup({ kind })
        const sections = screen.getAllByRole('region')
        expect(sections[sections.length - 1]).toHaveAccessibleName('Effects')
      }
    })

    it('adds an effect to the layer through the + menu', async () => {
      const props = setup()
      await userEvent.click(screen.getByRole('button', { name: 'Add effect' }))
      await userEvent.click(screen.getByRole('menuitem', { name: 'Blur' }))
      expect(props.onChange).toHaveBeenCalledWith({ effects: [expect.objectContaining({ type: 'blur', amount: 50 })] })
    })

    it('shows existing effects', () => {
      setup({ effects: [makeEffect('border')] })
      expect(screen.getByRole('group', { name: 'Border' })).toBeInTheDocument()
    })
  })
})

describe('PropertiesPanel shapes', () => {
  const shapeSetup = (kind: Parameters<typeof makeShapeLayer>[0]) => {
    const layer = makeShapeLayer(kind, 0, 0, 40, 30)
    const props = { onLinkedChange: vi.fn(), onChange: vi.fn(), onPreview: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }
    render(<PropertiesPanel layers={[layer]} linked={false} {...props} onChange={resolving(props.onChange, [layer])} />)
    return { layer, ...props }
  }

  it('shows a Shape section only for shape layers', () => {
    shapeSetup('star')
    expect(screen.getByRole('region', { name: 'Shape' })).toBeInTheDocument()
    cleanup()
    setup()
    expect(screen.queryByRole('region', { name: 'Shape' })).toBeNull()
  })

  it('edits patch the layer\'s shape, keeping its other settings', () => {
    const { layer, onChange } = shapeSetup('polygon')
    fireEvent.change(screen.getByRole('slider', { name: 'Sides' }), { target: { value: '7' } })
    expect(onChange).toHaveBeenCalledWith({ shape: { ...layer.shape, sides: 7 } })
  })

  it('shape settings skip non-shape layers in a mixed selection', () => {
    const shape = makeShapeLayer('rectangle', 0, 0, 10, 10)
    const image = makeLayer({ name: 'Img' })
    const onChange = vi.fn()
    render(<PropertiesPanel layers={[shape, image]} linked={false} onLinkedChange={vi.fn()} onPreview={vi.fn()} onGestureStart={vi.fn()} onGestureEnd={vi.fn()} onChange={resolving(onChange, [shape, image])} />)
    fireEvent.change(screen.getByRole('slider', { name: 'Corners' }), { target: { value: '9' } })
    expect(onChange).toHaveBeenCalledWith([{ shape: { ...shape.shape, corners: 9 } }, null])
  })
})

describe('PropertiesPanel line angle', () => {
  const lineSetup = (patch: Partial<Layer> = {}) => {
    const layer = { ...makeShapeLayer('line', 0, 0, 40, 40), ...patch }
    const onChange = vi.fn()
    render(<PropertiesPanel layers={[layer]} linked={false} onLinkedChange={vi.fn()} onPreview={vi.fn()} onGestureStart={vi.fn()} onGestureEnd={vi.fn()} onChange={resolving(onChange, [layer])} />)
    return onChange
  }

  it('the ° field shows the angle the line points in', () => {
    lineSetup()
    expect(field('°')).toHaveValue('45')
  })

  it('shows the angle of a mirrored line and of a line drawn horizontally', () => {
    lineSetup({ flipY: true })
    expect(field('°')).toHaveValue('-45')
    cleanup()
    lineSetup({ w: 40, h: 1 })
    expect(field('°')).toHaveValue('0')
  })

  it('typing an angle turns the line to it', async () => {
    const onChange = lineSetup()
    await userEvent.clear(field('°'))
    await userEvent.type(field('°'), '10{Enter}')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rotation: 10, flipX: false, flipY: false }))
  })
})



describe('PropertiesPanel crop effect', () => {
  const base = { linked: false, onLinkedChange: vi.fn(), onChange: vi.fn(), onPreview: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }
  const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'Add effect' }))

  it('Crop is added from the menu for a single image, which starts crop mode', async () => {
    const onAddCrop = vi.fn()
    render(<PropertiesPanel layers={[makeLayer()]} {...base} onAddCrop={onAddCrop} />)
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Crop' }))
    expect(onAddCrop).toHaveBeenCalledTimes(1)
    expect(base.onChange).not.toHaveBeenCalled()
  })

  it('Crop is disabled for other layer kinds, several layers, and when already cropped', async () => {
    for (const layers of [[makeLayer({ kind: 'uv' })], [makeShapeLayer('rectangle', 0, 0, 10, 10)], [makeLayer(), makeLayer()], [makeLayer({ effects: [makeEffect('crop')] })]]) {
      render(<PropertiesPanel layers={layers} {...base} />)
      await openMenu()
      expect(screen.getByRole('menuitem', { name: 'Crop' })).toBeDisabled()
      cleanup()
    }
  })

  it('the crop effect holds the Crop button that toggles crop mode', async () => {
    const onCrop = vi.fn()
    render(<PropertiesPanel layers={[makeLayer({ effects: [makeEffect('crop')] })]} {...base} onCrop={onCrop} />)
    await userEvent.click(screen.getByRole('button', { name: 'Crop' }))
    expect(onCrop).toHaveBeenCalledTimes(1)
  })
})

describe('PropertiesPanel with a cropped layer', () => {
  const cropped = () => makeLayer({ x: 10, y: 20, w: 100, h: 50, effects: withCrop([], { x: 0.5, y: 0, w: 0.5, h: 1 }) })
  const base = { linked: false, onLinkedChange: vi.fn(), onChange: vi.fn(), onPreview: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }

  it('shows the position and size of the kept area', () => {
    render(<PropertiesPanel layers={[cropped()]} {...base} />)
    expect(field('X')).toHaveValue('60')
    expect(field('Y')).toHaveValue('20')
    expect(field('W')).toHaveValue('50')
    expect(field('H')).toHaveValue('50')
  })

  it('editing X moves the whole picture so the kept area lands there', async () => {
    const layer = cropped()
    const onChange = vi.fn()
    render(<PropertiesPanel layers={[layer]} {...base} onChange={resolving(onChange, [layer])} />)
    await userEvent.clear(field('X'))
    await userEvent.type(field('X'), '0{Enter}')
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ x: -50, w: 100, h: 50 }))
  })

  it('editing W scales the picture with the kept area', async () => {
    const layer = cropped()
    const onChange = vi.fn()
    render(<PropertiesPanel layers={[layer]} {...base} onChange={resolving(onChange, [layer])} />)
    await userEvent.clear(field('W'))
    await userEvent.type(field('W'), '100{Enter}')
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ w: 200, h: 50 }))
  })
})

describe('PropertiesPanel: Image section', () => {
  const props = { linked: false, onLinkedChange: vi.fn(), onChange: vi.fn(), onPreview: vi.fn(), onGestureStart: vi.fn(), onGestureEnd: vi.fn() }
  const section = () => screen.queryByRole('region', { name: 'Image' })

  it('sits just above Effects on image and UV layers, offering the types each accepts', () => {
    for (const [kind, accept] of [['image', 'image/*'], ['uv', '.png,.svg,image/png,image/svg+xml']] as const) {
      render(<PropertiesPanel layers={[makeLayer({ kind })]} {...props} />)
      expect(section()!.nextElementSibling).toHaveAccessibleName('Effects')
      expect(screen.getByTestId('replace-image-input')).toHaveAttribute('accept', accept)
      expect(screen.getByRole('button', { name: 'Replace image' })).toHaveAttribute('title', expect.stringContaining('drop a file'))
      cleanup()
    }
  })

  it('is absent for other layer kinds and for multiple layers', () => {
    for (const layers of [[makeLayer({ kind: 'drawing' })], [makeShapeLayer('rectangle', 0, 0, 10, 10)], [makeLayer(), makeLayer()]]) {
      render(<PropertiesPanel layers={layers} {...props} />)
      expect(section()).toBeNull()
      cleanup()
    }
  })

  it('reports the picked or dropped file for the selected layer', async () => {
    const layer = makeLayer()
    const onReplaceImage = vi.fn()
    render(<PropertiesPanel layers={[layer]} {...props} onReplaceImage={onReplaceImage} />)
    const a = new File(['a'], 'a.png', { type: 'image/png' })
    const b = new File(['b'], 'b.png', { type: 'image/png' })
    await userEvent.upload(screen.getByTestId('replace-image-input'), a)
    fireEvent.drop(screen.getByRole('button', { name: /Replace image/ }), { dataTransfer: { types: ['Files'], files: [b] } })
    expect(onReplaceImage.mock.calls).toEqual([[layer.id, a], [layer.id, b]])
  })
})
