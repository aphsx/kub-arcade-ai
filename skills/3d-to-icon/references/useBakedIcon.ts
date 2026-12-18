/**
 * React hook wrapper for `bakeIcon()` (Next.js / React 18 & 19 StrictMode safe).
 * Re-bakes only when id, sourceObject, mode, passDepth, or variantKey changes.
 */
import { useEffect, useState } from 'react'
import type * as THREE from 'three'
import { bakeIcon, type BakeIconOptions } from './iconBaker'

export interface UseBakedIconResult {
  url: string | null
  loading: boolean
}

export function useBakedIcon(
  id: string | null | undefined,
  sourceObject: THREE.Object3D | null | undefined,
  options?: BakeIconOptions,
): UseBakedIconResult {
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const mode = options?.mode ?? 'stylized-icon'
  const outlineStyle = options?.outlineStyle ?? (mode === 'faithful' ? 'none' : 'ink')
  const passDepth = options?.passDepth ?? 2
  const size = options?.size ?? 128
  const cacheVersion = options?.cacheVersion ?? 1
  const variantKey = options?.variantKey ?? ''
  const bgTop = options?.bgGradient?.[0] ?? ''
  const bgBot = options?.bgGradient?.[1] ?? ''
  const bgSunburst = Boolean(options?.bgSunburst)
  const addSparkle = options?.addSparkle
  const border = options?.cardBorderColor ?? ''

  useEffect(() => {
    if (!id || !sourceObject) {
      setUrl(null)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)

    void bakeIcon(id, sourceObject, options).then((result) => {
      if (cancelled) return
      setUrl(result)
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
    // Depend on primitive option keys so inline option objects never cause infinite re-bakes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    id,
    sourceObject,
    mode,
    outlineStyle,
    passDepth,
    size,
    cacheVersion,
    variantKey,
    bgTop,
    bgBot,
    bgSunburst,
    addSparkle,
    border,
  ])

  return { url, loading }
}
