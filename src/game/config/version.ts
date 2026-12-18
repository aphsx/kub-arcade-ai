/**
 * Game Version Configuration (4-segment pre-demo scheme)
 *
 * Format: v{MAJOR}.{STAGE}.{MILESTONE}.{PATCH}
 *   - MAJOR:     0 = Pre-release, 1 = Public Launch / Production
 *   - STAGE:     0 = Pre-Alpha (heavy dev), 1 = Alpha, 2+ = Beta, 9 = Demo RC
 *   - MILESTONE: Major feature/architecture checkpoint within current stage (2 = Frontier 2.0)
 *   - PATCH:     Auto-derived from git commit count (with floor fallback for shallow clones)
 *
 * See docs/VERSIONING.md for full rules and should/should-not guidelines.
 */

export const VERSION_MAJOR = 0
export const VERSION_STAGE = 0
export const VERSION_MILESTONE = 2
export const VERSION_CODENAME = 'Frontier 2.0'

/**
 * Floor fallback for PATCH when building in shallow git clones (e.g. Vercel depth=10)
 * or environments without `.git`. Bump occasionally at major checkpoints.
 */
export const VERSION_PATCH_FLOOR = 148

function resolvePatchNumber(): number {
  const raw = process.env.NEXT_PUBLIC_APP_BUILD_PATCH
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.max(parsed, VERSION_PATCH_FLOOR)
  }
  return VERSION_PATCH_FLOOR
}

export const VERSION_PATCH = resolvePatchNumber()
export const VERSION_GIT_SHA = process.env.NEXT_PUBLIC_APP_GIT_SHA || 'dev'

export const GAME_VERSION = `v${VERSION_MAJOR}.${VERSION_STAGE}.${VERSION_MILESTONE}.${VERSION_PATCH}`
export const GAME_VERSION_FULL = `${GAME_VERSION}+${VERSION_GIT_SHA}`
