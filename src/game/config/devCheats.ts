/**
 * Explicit opt-in gate for the Dev Sandbox & Cheats system.
 * Hidden and disabled whenever NEXT_PUBLIC_ENABLE_DEV_CHEATS is unset or empty.
 */
const rawDevCheatsEnv = (process.env.NEXT_PUBLIC_ENABLE_DEV_CHEATS ?? '').trim().toLowerCase()

export const IS_DEV_CHEATS_ENABLED = rawDevCheatsEnv === 'true' || rawDevCheatsEnv === '1'
