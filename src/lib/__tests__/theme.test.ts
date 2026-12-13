import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useTheme } from '../theme'

const mockSystem = (light: boolean) =>
  vi.stubGlobal('matchMedia', () => ({
    matches: light,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

describe('useTheme', () => {
  it('defaults to auto and follows the OS (dark)', () => {
    mockSystem(false)
    const { result } = renderHook(() => useTheme())
    expect(result.current.pref).toBe('auto')
    expect(result.current.resolved).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('auto resolves to light when the OS prefers light', () => {
    mockSystem(true)
    const { result } = renderHook(() => useTheme())
    expect(result.current.resolved).toBe('light')
  })

  it('set() applies and persists the preference', () => {
    mockSystem(false)
    const { result } = renderHook(() => useTheme())
    act(() => result.current.set('light'))
    expect(result.current.resolved).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('psx-theme')).toBe('light')
  })

  it('restores a saved preference and ignores invalid values', () => {
    mockSystem(false)
    localStorage.setItem('psx-theme', 'light')
    expect(renderHook(() => useTheme()).result.current.pref).toBe('light')
    localStorage.setItem('psx-theme', 'purple')
    expect(renderHook(() => useTheme()).result.current.pref).toBe('auto')
  })

  it('reacts to OS theme changes while on auto', () => {
    let handler: () => void = () => {}
    const mq = {
      matches: false,
      addEventListener: (_: string, h: () => void) => (handler = h),
      removeEventListener: () => {},
    }
    vi.stubGlobal('matchMedia', () => mq)
    const { result } = renderHook(() => useTheme())
    expect(result.current.resolved).toBe('dark')
    mq.matches = true
    act(() => handler())
    expect(result.current.resolved).toBe('light')
  })
})
