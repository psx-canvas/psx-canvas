import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeFile } from '../../test/helpers'
import { useFileDrop } from '../useFileDrop'

function dragEvent(type: string, files: File[] | null) {
  const e = new Event(type, { cancelable: true }) as Event & { dataTransfer: unknown }
  e.dataTransfer = { types: files ? ['Files'] : ['text/plain'], files: files ?? [] }
  return e
}

describe('useFileDrop', () => {
  it('is dragging while files hover, and clears on leave', () => {
    const { result } = renderHook(() => useFileDrop(() => {}))
    act(() => void window.dispatchEvent(dragEvent('dragenter', [])))
    expect(result.current).toBe(true)
    act(() => void window.dispatchEvent(dragEvent('dragleave', [])))
    expect(result.current).toBe(false)
  })

  it('handles nested enter/leave pairs', () => {
    const { result } = renderHook(() => useFileDrop(() => {}))
    act(() => {
      window.dispatchEvent(dragEvent('dragenter', []))
      window.dispatchEvent(dragEvent('dragenter', []))
      window.dispatchEvent(dragEvent('dragleave', []))
    })
    expect(result.current).toBe(true)
  })

  it('ignores non-file drags', () => {
    const { result } = renderHook(() => useFileDrop(() => {}))
    act(() => void window.dispatchEvent(dragEvent('dragenter', null)))
    expect(result.current).toBe(false)
  })

  it('calls onDrop with dropped files, prevents default, and clears dragging', () => {
    const onDrop = vi.fn()
    const { result } = renderHook(() => useFileDrop(onDrop))
    const f = makeFile('a.png')
    const e = dragEvent('drop', [f])
    act(() => {
      window.dispatchEvent(dragEvent('dragenter', [f]))
      window.dispatchEvent(e)
    })
    expect(e.defaultPrevented).toBe(true)
    expect(onDrop).toHaveBeenCalledWith([f])
    expect(result.current).toBe(false)
  })

  it('does not call onDrop for an empty drop and removes listeners on unmount', () => {
    const onDrop = vi.fn()
    const { unmount } = renderHook(() => useFileDrop(onDrop))
    act(() => void window.dispatchEvent(dragEvent('drop', [])))
    expect(onDrop).not.toHaveBeenCalled()
    unmount()
    window.dispatchEvent(dragEvent('drop', [makeFile('a.png')]))
    expect(onDrop).not.toHaveBeenCalled()
  })
})
