/**
 * How each hero moves: numbers for the `--gaits` mode of build-riftborn-knight.mjs.
 *
 * Every hero has their own walk and run in four directions (F, B, L, R) plus a Step for turning on
 * the spot. Those clips carry the legs, spine and head only. Arms belong to the weapon, so they are
 * separate `Arms_<set>_Walk / Run` clips that HeroAnimator.ts plays on the same step.
 *
 * T = seconds per two steps, duty = share of it a foot is planted, width = distance between the
 * feet (1 = hip width), drop = crouch, bob = bounce, lift = how high the feet come up, lean = into
 * the movement, sway / roll = hips over the planted foot (metres / degrees), twist = hips turning
 * with the legs, shoulders = share of it the chest answers with, rock = chest tipping side to side,
 * toe = feet turned out, head = chin (+ down).
 */
export const HERO_GAITS = {
  // Aldric: upright and measured, a man in plate armour
  Knight: {
    walk: { T: 0.6, duty: 0.38, width: 1.05, drop: 0.045, bob: 0.018, lift: 0.12, lean: 4, sway: 0.016, roll: 2, twist: 6, shoulders: 1.1, rock: 1.5, toe: 5, head: 0 },
    run: { T: 0.5, duty: 0.23, width: 0.95, drop: 0.055, bob: 0.032, lift: 0.22, lean: 12, sway: 0.012, roll: 2, twist: 8, shoulders: 1.1, rock: 2, toe: 3, head: -2 },
  },
  // Bram: wide heavy stomps, shoulders rolling, head down like a bull
  Berserker: {
    walk: { T: 0.66, duty: 0.35, width: 1.4, drop: 0.075, bob: 0.034, lift: 0.17, lean: 10, sway: 0.034, roll: 3, twist: 10, shoulders: 1.7, rock: 5, toe: 13, head: 2 },
    run: { T: 0.53, duty: 0.22, width: 1.25, drop: 0.08, bob: 0.046, lift: 0.27, lean: 20, sway: 0.024, roll: 3, twist: 12, shoulders: 1.6, rock: 5, toe: 9, head: -4 },
  },
  // Lyra: light skipping steps, robe and hat kept upright
  Mage: {
    walk: { T: 0.56, duty: 0.4, width: 0.6, drop: 0.035, bob: 0.03, lift: 0.1, lean: 2, sway: 0.02, roll: 4.5, twist: 7, shoulders: 0.8, rock: 1, toe: 1, head: -2 },
    run: { T: 0.46, duty: 0.24, width: 0.6, drop: 0.05, bob: 0.04, lift: 0.18, lean: 8, sway: 0.016, roll: 4, twist: 8, shoulders: 0.9, rock: 1.5, toe: 0, head: -2 },
  },
  // Sylva: springy forest runner, long strides and quick feet
  Ranger: {
    walk: { T: 0.58, duty: 0.37, width: 0.6, drop: 0.045, bob: 0.03, lift: 0.16, lean: 7, sway: 0.016, roll: 4, twist: 9, shoulders: 1, rock: 1, toe: 0, head: -2 },
    run: { T: 0.5, duty: 0.21, width: 0.55, drop: 0.05, bob: 0.05, lift: 0.28, lean: 16, sway: 0.012, roll: 3.5, twist: 11, shoulders: 1, rock: 1.5, toe: 0, head: -4 },
  },
  // Kage: low glide, no bounce at all, feet on one line
  Assassin: {
    walk: { T: 0.54, duty: 0.4, width: 0.65, drop: 0.115, bob: 0.006, lift: 0.08, lean: 16, sway: 0.008, roll: 1, twist: 9, shoulders: 1, rock: 0, toe: 0, head: -6 },
    run: { T: 0.44, duty: 0.25, width: 0.6, drop: 0.12, bob: 0.012, lift: 0.19, lean: 30, sway: 0.006, roll: 1, twist: 9, shoulders: 0.9, rock: 0, toe: 0, head: -14 },
  },
  // Mirelle: short bouncy steps with a clear swing of the hips
  Summoner: {
    walk: { T: 0.52, duty: 0.42, width: 0.65, drop: 0.04, bob: 0.026, lift: 0.12, lean: 3, sway: 0.03, roll: 6, twist: 9, shoulders: 0.9, rock: 2.5, toe: 2, head: -1 },
    run: { T: 0.45, duty: 0.25, width: 0.65, drop: 0.05, bob: 0.042, lift: 0.21, lean: 10, sway: 0.022, roll: 5, twist: 10, shoulders: 0.9, rock: 2.5, toe: 1, head: -2 },
  },
}

/**
 * Directions as degrees to the character's left. `hips` = how far the pelvis and feet turn that way
 * while the chest keeps facing ahead. `k` changes the forward gait.
 */
export const GAIT_DIRS = {
  F: { dir: 0, hips: 0, k: { walk: {}, run: {} } },
  B: { dir: 180, hips: 0, k: { walk: { T: 0.94, lean: -0.1, lift: 0.8 }, run: { T: 0.88, lean: 0.12, lift: 0.62, twist: 0.6 } } },
  L: { dir: 90, hips: 38, k: { walk: { T: 0.94, lean: 0.5 }, run: { T: 0.92, lean: 0.55, lift: 0.8 } } },
  R: { dir: -90, hips: -38, k: { walk: { T: 0.94, lean: 0.5 }, run: { T: 0.92, lean: 0.55, lift: 0.8 } } },
}

const AIR = { footL: null, footR: null }
/** The 0.18 s dash, legs and spine only: a push-off and a stretched glide just above the ground. */
export const DASHES = {
  Dash_F: [
    { t: 0, hips: [0, -0.1, 0], lean: 24, thigh: [-50, 12], knee: [70, 30], ...AIR },
    { t: 0.07, hips: [0, -0.07, 0.04], lean: 40, head: -26, thigh: [-78, 34], knee: [62, 22], ...AIR },
    { t: 0.24, hips: [0, -0.09, 0.02], lean: 34, head: -22, thigh: [-66, 28], knee: [66, 34], ...AIR },
  ],
  Dash_B: [
    { t: 0, hips: [0, -0.12, 0], lean: 14, thigh: [-40, -20], knee: [60, 50], ...AIR },
    { t: 0.07, hips: [0, -0.06, -0.04], lean: 16, head: -12, thigh: [-48, 10], knee: [24, 58], ...AIR },
    { t: 0.24, hips: [0, -0.1, -0.02], lean: 20, head: -14, thigh: [-40, 2], knee: [36, 58], ...AIR },
  ],
  Dash_L: [
    { t: 0, yaw: 20, twist: -20, hips: [0, -0.12, 0], lean: 14, thigh: [-40, -10], knee: [66, 40], ...AIR },
    { t: 0.07, yaw: 48, twist: -48, hips: [0.03, -0.09, 0], lean: 20, roll: -16, head: -10, thigh: [-70, 26], knee: [56, 26], ...AIR },
    { t: 0.24, yaw: 40, twist: -40, hips: [0.02, -0.1, 0], lean: 18, roll: -10, head: -8, thigh: [-56, 20], knee: [60, 36], ...AIR },
  ],
  Dash_R: [
    { t: 0, yaw: -20, twist: 20, hips: [0, -0.12, 0], lean: 14, thigh: [-10, -40], knee: [40, 66], ...AIR },
    { t: 0.07, yaw: -48, twist: 48, hips: [-0.03, -0.09, 0], lean: 20, roll: 16, head: -10, thigh: [26, -70], knee: [26, 56], ...AIR },
    { t: 0.24, yaw: -40, twist: 40, hips: [-0.02, -0.1, 0], lean: 18, roll: 10, head: -8, thigh: [20, -56], knee: [36, 60], ...AIR },
  ],
}
