import { describe, expect, it } from 'vitest'
import { clearAutosave, readAutosave, writeAutosave } from '../autosaveStore'

describe('autosaveStore', () => {
  it('has nothing stored at first', async () => {
    expect(await readAutosave()).toBeNull()
  })

  it('stores and returns the latest record', async () => {
    await writeAutosave({ json: '{"a":1}', dirty: true })
    await writeAutosave({ json: '{"a":2}', dirty: false })
    expect(await readAutosave()).toEqual({ json: '{"a":2}', dirty: false })
  })

  it('clears the record', async () => {
    await writeAutosave({ json: '{}', dirty: true })
    await clearAutosave()
    expect(await readAutosave()).toBeNull()
  })

  it('reads as empty when IndexedDB is unavailable', async () => {
    const real = globalThis.indexedDB
    // @ts-expect-error simulating a browser without IndexedDB
    globalThis.indexedDB = undefined
    expect(await readAutosave()).toBeNull()
    globalThis.indexedDB = real
  })
})
