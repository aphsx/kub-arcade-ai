/**
 * Game Version Configuration (SemVer + Automated Build Number)
 *
 * Format: v{MAJOR}.{MINOR}.{PATCH} (b{BUILD})
 *   - MAJOR: 0 = Pre-release (Early Dev / Alpha / Beta), 1 = Public Launch / Production
 *   - MINOR: Stage / major content milestone (0 = Pre-Alpha, 1 = Alpha, 2+ = Beta)
 *   - PATCH: Playable release / deploy patch (bumped manually per actual release, NOT per commit)
 *   - BUILD: Auto-incrementing build counter from CI/Git (for bug reports & screenshot triage)
 *
 * See docs/VERSIONING.md for full rules and should/should-not guidelines.
 */

export const VERSION_MAJOR = 0
export const VERSION_MINOR = 0
export const VERSION_PATCH = 2
export const VERSION_CODENAME = 'Frontier 2.0'

/**
 * Floor fallback for BUILD when running in shallow git clones (e.g. Vercel depth=10)
 * or environments without `.git`. Bump occasionally at major checkpoints.
 */
export const VERSION_BUILD_FLOOR = 148

function resolveBuildNumber(): number {
  const raw = process.env.NEXT_PUBLIC_APP_BUILD_PATCH
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.max(parsed, VERSION_BUILD_FLOOR)
  }
  return VERSION_BUILD_FLOOR
}

export const VERSION_BUILD = resolveBuildNumber()
export const VERSION_GIT_SHA = process.env.NEXT_PUBLIC_APP_GIT_SHA || 'dev'

export const GAME_VERSION_SHORT = `v${VERSION_MAJOR}.${VERSION_MINOR}.${VERSION_PATCH}`
export const GAME_VERSION = `${GAME_VERSION_SHORT} (b${VERSION_BUILD})`
export const GAME_VERSION_FULL = `${GAME_VERSION_SHORT}+b${VERSION_BUILD}.${VERSION_GIT_SHA}`
