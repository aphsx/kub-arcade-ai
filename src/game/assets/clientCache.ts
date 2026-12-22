/**
 * Failure-safe IndexedDB cache (`verdant-cache-v1`) for heavy reload assets:
 * - 3D baked weapon icon DataURLs (`ICON_CACHE_VER`)
 * - Triple 384x384 terrain splatmap Uint8Array buffers (`SPLAT_CACHE_VER`)
 * - 1024x1024 Topographic Atlas image Blob (`ATLAS_CACHE_VER`)
 * - Fetched .glb ArrayBuffers (`GLB_CACHE_VER`)
 *
 * Gracefully degrades to a silent no-op in SSR, incognito/restricted browsers,
 * or quota-exceeded environments.
 */

import { WORLD_GEN_VERSION, WORLD_HALF } from '@/game/world/worldLayout'

const DB_NAME = 'verdant-cache-v1'
const DB_VERSION = 1
const STORE_NAME = 'kv'

export const ICON_CACHE_VER = 'icon-v5-toon'
/** World-derived caches are keyed on `WORLD_GEN_VERSION`: bump it in worldLayout.ts to rebuild. */
export const SPLAT_CACHE_VER = `splat-${WORLD_GEN_VERSION}-w${WORLD_HALF}-s384`
export const ATLAS_CACHE_VER = `atlas-${WORLD_GEN_VERSION}-w${WORLD_HALF}-1024`
export const GLB_CACHE_VER = 'glb-v1'

let dbPromise: Promise<IDBDatabase | null> | null = null
let disabled = false

function openDb(): Promise<IDBDatabase | null> {
  if (disabled || typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null)
  }
  if (dbPromise) return dbPromise

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => {
        disabled = true
        resolve(null)
      }
      req.onblocked = () => resolve(null)
    } catch {
      disabled = true
      resolve(null)
    }
  })

  return dbPromise
}

export async function getCached<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb()
    if (!db) return null
    return await new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const req = store.get(key)
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null)
        req.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  } catch {
    return null
  }
}

export async function setCached(key: string, value: unknown): Promise<void> {
  try {
    const db = await openDb()
    if (!db) return
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        store.put(value, key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
      } catch {
        resolve()
      }
    })
  } catch {
    // Silent fallback on quota or storage restrictions
  }
}

export async function getCachedMany<T>(keys: string[]): Promise<Map<string, T>> {
  const out = new Map<string, T>()
  if (keys.length === 0) return out
  try {
    const db = await openDb()
    if (!db) return out
    return await new Promise<Map<string, T>>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        let pending = keys.length
        for (const key of keys) {
          const req = store.get(key)
          req.onsuccess = () => {
            if (req.result !== undefined && req.result !== null) {
              out.set(key, req.result as T)
            }
            pending -= 1
            if (pending === 0) resolve(out)
          }
          req.onerror = () => {
            pending -= 1
            if (pending === 0) resolve(out)
          }
        }
      } catch {
        resolve(out)
      }
    })
  } catch {
    return out
  }
}
