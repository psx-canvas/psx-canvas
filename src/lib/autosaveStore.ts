/** Where the autosave lives: one record in IndexedDB, restored when the app next starts. */
const DB = 'psx-canvas'
const STORE = 'autosave'
const KEY = 'current'

export interface AutosaveRecord {
  /** Serialized project (`projectToJson`). */
  json: string
  /** True when it differs from what was last saved to a file, so it is still "unsaved" after a restore. */
  dirty: boolean
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const writeAutosave = (rec: AutosaveRecord) => run('readwrite', (s) => s.put(rec, KEY)).then(() => undefined)

export const clearAutosave = () => run('readwrite', (s) => s.delete(KEY)).then(() => undefined)

/** The stored record, or null if there is none (or storage is unavailable). */
export async function readAutosave(): Promise<AutosaveRecord | null> {
  try {
    const rec = await run<unknown>('readonly', (s) => s.get(KEY))
    return rec && typeof (rec as AutosaveRecord).json === 'string' ? (rec as AutosaveRecord) : null
  } catch {
    return null
  }
}
