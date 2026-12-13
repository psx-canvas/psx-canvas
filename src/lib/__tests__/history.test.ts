import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useHistory } from '../history'

const setup = () => renderHook(() => useHistory(() => ({ n: 0 })))

describe('useHistory', () => {
  it('starts with the initial state and nothing to undo/redo', () => {
    const { result } = setup()
    expect(result.current.state).toEqual({ n: 0 })
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(false)
  })

  it('commit records an undoable step; undo/redo walk it', () => {
    const { result } = setup()
    act(() => result.current.commit((p) => ({ n: p.n + 1 })))
    act(() => result.current.commit((p) => ({ n: p.n + 1 })))
    expect(result.current.state.n).toBe(2)
    act(() => result.current.undo())
    expect(result.current.state.n).toBe(1)
    expect(result.current.canRedo).toBe(true)
    act(() => result.current.redo())
    expect(result.current.state.n).toBe(2)
    expect(result.current.canRedo).toBe(false)
  })

  it('commit returning the same object is a no-op', () => {
    const { result } = setup()
    act(() => result.current.commit((p) => p))
    expect(result.current.canUndo).toBe(false)
  })

  it('a new commit clears the redo stack', () => {
    const { result } = setup()
    act(() => result.current.commit(() => ({ n: 1 })))
    act(() => result.current.undo())
    act(() => result.current.commit(() => ({ n: 5 })))
    expect(result.current.canRedo).toBe(false)
  })

  it('undo/redo with empty stacks do nothing', () => {
    const { result } = setup()
    act(() => result.current.undo())
    act(() => result.current.redo())
    expect(result.current.state.n).toBe(0)
  })

  it('preview changes state without history; record adds one step for the gesture', () => {
    const { result } = setup()
    const base = result.current.state
    act(() => result.current.preview(() => ({ n: 1 })))
    act(() => result.current.preview(() => ({ n: 2 })))
    expect(result.current.state.n).toBe(2)
    expect(result.current.canUndo).toBe(false)
    act(() => result.current.record(base))
    expect(result.current.canUndo).toBe(true)
    act(() => result.current.undo())
    expect(result.current.state).toBe(base)
  })

  it('reset replaces state and forgets history', () => {
    const { result } = setup()
    act(() => result.current.commit(() => ({ n: 1 })))
    act(() => result.current.reset({ n: 9 }))
    expect(result.current.state.n).toBe(9)
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(false)
  })

  it('caps history at 200 steps', () => {
    const { result } = setup()
    for (let i = 0; i < 205; i++) act(() => result.current.commit((p) => ({ n: p.n + 1 })))
    let undos = 0
    while (result.current.canUndo) {
      act(() => result.current.undo())
      undos++
    }
    expect(undos).toBe(200)
    expect(result.current.state.n).toBe(5)
  })
})
