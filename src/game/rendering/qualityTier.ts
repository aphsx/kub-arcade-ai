/**
 * Graphics quality tiers.
 *
 * `high` is the original look (pixel ratio up to 1.5, 4x MSAA, 1024 sun shadow map) and stays
 * the default on desktops/laptops. Phones and tablets (iPad included, even with a keyboard
 * attached) default to `balanced`, which keeps every effect, model, light and shadow and only
 * renders fewer pixels and MSAA samples, the main source of GPU heat on Apple tablets.
 * The adaptive resolution scaler in GameEngine still runs inside the chosen tier's ceiling.
 */
export type QualityTier = 'high' | 'balanced' | 'low'
export type QualitySetting = 'auto' | QualityTier

export interface QualityPreset {
  /** Highest renderer pixel ratio this tier allows (still capped by devicePixelRatio). */
  maxPixelRatio: number
  /** Highest MSAA sample count for the scene render target. */
  maxSamples: number
  /** Sun shadow map resolution (square). */
  shadowMapSize: number
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  high: { maxPixelRatio: 1.5, maxSamples: 4, shadowMapSize: 1024 },
  balanced: { maxPixelRatio: 1.25, maxSamples: 2, shadowMapSize: 1024 },
  low: { maxPixelRatio: 1, maxSamples: 0, shadowMapSize: 512 },
}

/**
 * Mobile-class GPU: a touch-first device (coarse pointer, no hover) or an iPad, which reports
 * itself as a Mac but has more than one touch point. Unlike the HUD's touch-mode detection this
 * does not flip when a keyboard or mouse is used, because the GPU stays the same.
 */
export function isMobileClassDevice(): boolean {
  if (typeof window === 'undefined') return false
  const coarseNoHover = window.matchMedia?.('(pointer: coarse) and (hover: none)').matches ?? false
  if (coarseNoHover) return true
  const nav = window.navigator
  const touchPoints = nav?.maxTouchPoints ?? 0
  const ua = nav?.userAgent ?? ''
  return touchPoints > 1 && /Macintosh|iPad|iPhone|Android/i.test(ua)
}

export function resolveQualityTier(setting: QualitySetting | undefined): QualityTier {
  if (setting === 'high' || setting === 'balanced' || setting === 'low') return setting
  return isMobileClassDevice() ? 'balanced' : 'high'
}
