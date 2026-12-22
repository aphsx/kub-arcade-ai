/**
 * Stances, gaits and three-hit combos for every weapon type, in the key format of
 * build-riftborn-knight.mjs (`--clips` mode). Blades use the Idle / Slash / Backslash / Cleave clips
 * already in every hero file. Contact times are mirrored in src/game/combat/weaponStances.ts.
 *
 * Extra fields: `two` left hand on the grip, `gap` metres between the fists, `gripL` = left fist as
 * [grip axis (thumb side), knuckles], `stow` shield on the back. `blade` / `edge` are the same two
 * axes for the right fist.
 */
const D = Math.PI / 180
/** Straight ahead seen from a chest turned by `twist` degrees, tipped up by `up`. */
const ahead = (twist, up = 0) => [-Math.sin(twist * D), up, Math.cos(twist * D)]
const BACK_FOOT = { footL: [0.16, 0.085, 0.3, 0], footR: [-0.15, 0.15, -0.2, 22] }
const RIGHT_LEAD = { footL: [0.16, 0.15, -0.22, 22], footR: [-0.15, 0.085, 0.3, 0] }

// ---------------------------------------------------------------- axe / hammer: both hands, head high
const HEAVY = {
  two: 1, gap: 0.1, stow: 1, tilt: 0, hips: [0, -0.07, 0], lean: 8, twist: -14,
  R: [[-0.3, -0.85, 0.25], [0.5, -0.15, 0.85]], blade: [-0.42, 0.78, 0.46], edge: [0.15, -0.45, 0.88],
  footL: [0.17, 0.085, 0.13, 0], footR: [-0.18, 0.085, -0.13, 0],
}
const OVERHEAD = [
  { hips: [0, -0.02, -0.04], lean: -16, twist: -6, head: 0, R: [[-0.2, 0.95, 0.24], [0.36, 0.6, -0.72]], blade: [0, -0.2, -0.98], edge: [0, 0.98, -0.2] },
  { ...BACK_FOOT, hips: [0, -0.05, 0.05], lean: 4, twist: 0, R: [[-0.16, 0.62, 0.77], [0.32, 0.7, 0.64]], blade: [0, 0.88, 0.47], edge: [0, -0.47, 0.88] },
  { ...BACK_FOOT, hips: [0, -0.17, 0.12], lean: 32, twist: 0, head: -20, R: [[-0.12, -0.28, 0.95], [0.3, -0.42, 0.86]], blade: [0, -0.18, 0.98], edge: [0, -0.98, -0.18] },
  { ...BACK_FOOT, hips: [0, -0.2, 0.13], lean: 36, twist: 0, head: -22, R: [[-0.12, -0.42, 0.9], [0.3, -0.52, 0.8]], blade: [0, -0.3, 0.95], edge: [0, -0.95, -0.3] },
]

// ---------------------------------------------------------------- polearm: right hand leads, side-on
const POLE = {
  two: 1, gap: 0.2, stow: 1, tilt: 0, hips: [0, -0.09, 0], lean: 8, twist: 34, head: 0,
  R: [[-0.05, -0.82, 0.55], [-0.1, 0, 0.99]], blade: ahead(34, 0.22), edge: [0.1, -1, 0.2],
  footL: [0.17, 0.085, -0.15, 0], footR: [-0.15, 0.085, 0.15, 0],
}

// ---------------------------------------------------------------- daggers: low, both blades out
const DAGGER = {
  tilt: 0.25, hips: [0, -0.11, 0], lean: 15, twist: -12, head: -8,
  R: [[-0.45, -0.75, 0.3], [0.25, 0.1, 0.96]], blade: [0.3, 0.3, 0.9], edge: [0.2, -0.9, 0.35],
  L: [[0.45, -0.7, 0.4], [-0.35, 0.15, 0.92]], gripL: [[-0.45, 0.3, 0.84], [0, -1, 0.35]],
  footL: [0.18, 0.085, 0.16, 0], footR: [-0.18, 0.12, -0.16, 14],
}

/** Both arms thrown wide, edges leading */
const FLUNG = {
  R: [[-0.86, -0.3, 0.3], [-0.85, -0.15, 0.45]], blade: [-0.9, 0.05, 0.35], edge: [-0.35, -0.2, 0.9],
  L: [[0.86, -0.3, 0.3], [0.85, -0.15, 0.45]], gripL: [[0.9, 0.05, 0.35], [0.35, -0.2, 0.9]],
}
/** Both arms swept back in a rush */
const TRAILING = {
  R: [[-0.5, -0.5, -0.7], [-0.4, -0.3, -0.86]], blade: [-0.45, 0.2, -0.87], edge: [-0.2, -0.95, 0],
  L: [[0.5, -0.5, -0.7], [0.4, -0.3, -0.86]], gripL: [[0.45, 0.2, -0.87], [0.2, -0.95, 0]],
}
/** Wrists crossed before the face, blades upright */
const CROSSED = {
  R: [[-0.3, -0.5, 0.81], [0.6, 0.66, 0.45]], blade: [0.35, 0.93, 0.05], edge: [0.5, 0, 0.86],
  L: [[0.3, -0.5, 0.81], [-0.6, 0.66, 0.45]], gripL: [[-0.35, 0.93, 0.05], [-0.5, 0, 0.86]],
}

// ---------------------------------------------------------------- fists: boxing guard
const FIST = {
  tilt: 0, hips: [0, -0.08, 0], lean: 10, twist: -20, head: -4,
  R: [[-0.3, -0.85, 0.4], [0.25, 0.8, 0.55]], blade: [0.35, 0.5, -0.8], edge: [0.25, 0.8, 0.55],
  L: [[0.25, -0.65, 0.7], [-0.1, 0.72, 0.68]], gripL: [[-0.35, 0.6, -0.7], [-0.1, 0.72, 0.68]],
  footL: [0.16, 0.085, 0.15, 0], footR: [-0.17, 0.12, -0.15, 14],
}

// ---------------------------------------------------------------- bow: left hand holds it, side-on to shoot
const BOW = {
  tilt: 0, hips: [0, -0.04, 0], lean: 4, twist: -16,
  L: [[0.35, -0.86, 0.3], [-0.05, -0.35, 0.93]], gripL: [[0.35, 0.9, 0.2], [-0.1, -0.2, 0.97]],
  R: [[-0.32, -0.92, 0.1], [0.3, -0.45, 0.84]], blade: [0.1, 0.9, 0.4], edge: [0.3, -0.4, 0.86],
  footL: [0.16, 0.085, 0.11, 0], footR: [-0.17, 0.085, -0.1, 0],
}
const SIDE = -58
const AIM = {
  hips: [0, -0.07, 0], twist: SIDE, lean: 0, head: 0,
  L: [ahead(SIDE), ahead(SIDE, 0.04)], gripL: [[0, 1, 0], ahead(SIDE)],
  R: [[-0.82, 0.05, -0.45], [0.86, 0.12, 0.5]], blade: [0, 1, 0], edge: [0.86, 0.12, 0.5],
  footL: [0.15, 0.085, 0.2, 0], footR: [-0.17, 0.085, -0.18, 0],
}

/** Level and square to the aim: the axis of a bow laid flat */
const ACROSS = [Math.cos(SIDE * D), 0, Math.sin(SIDE * D)]
const WIDE = { footL: [0.17, 0.085, 0.3, 0], footR: [-0.2, 0.085, -0.26, 0] }
const SKYWARD = { L: [ahead(SIDE, 1.1), ahead(SIDE, 1.2)], gripL: [[Math.sin(SIDE * D), 0.9, -Math.cos(SIDE * D)], ahead(SIDE, 1.1)] }

// ---------------------------------------------------------------- staff upright, wand like a baton
const STAFF = {
  tilt: 0, hips: [0, -0.03, 0], lean: 3, twist: -6,
  R: [[-0.42, -0.82, 0.38], [-0.12, -0.15, 0.98]], blade: [-0.06, 0.99, 0.1], edge: [0, -0.1, 1],
  L: [[0.32, -0.94, 0.05], [0.05, -0.75, 0.65]],
}
const WAND = {
  tilt: 0.35, hips: [0, -0.05, 0], lean: 5, twist: -14,
  R: [[-0.32, -0.88, 0.3], [0.05, 0.2, 0.97]], blade: [0.05, 0.62, 0.78], edge: [0, -0.78, 0.62],
  L: [[0.4, -0.88, -0.1], [0.05, -0.35, 0.93]],
  footL: [0.16, 0.085, 0.1, 0], footR: [-0.17, 0.085, -0.09, 0],
}

const breathe = (k, set, dy = 0.012) => {
  const [x, y, z] = set.hips
  return [k(0, set), k(1.3, { ...set, hips: [x, y - dy, z], lean: set.lean + 1.2, head: (set.head ?? 0) + 2 }), k(2.6, set)]
}

export const weaponClips = (k) => ({
  Heavy_Idle: breathe(k, HEAVY),
  // right shoulder down to the left hip
  Heavy_1: [
    k(0, HEAVY),
    k(0.13, { ...HEAVY, twist: -44, lean: -4, R: [[-0.5, 0.4, 0.5], [0.3, 0.92, -0.2]], blade: [-0.6, 0.3, -0.74], edge: [-0.25, 0.85, 0.45] }),
    k(0.19, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.08, 0.05], twist: -12, lean: 8, R: [[-0.3, 0.3, 0.9], [0.25, 0.4, 0.88]], blade: [-0.6, 0.62, 0.5], edge: [0.6, -0.1, 0.8] }),
    k(0.24, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.11, 0.1], twist: 14, lean: 20, head: -8, R: [[-0.2, -0.25, 0.95], [0.25, -0.3, 0.92]], blade: [-0.02, -0.05, 1], edge: [0.8, -0.6, 0] }),
    k(0.34, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.13, 0.1], twist: 44, lean: 24, head: -8, R: [[0.1, -0.6, 0.79], [0.7, -0.5, 0.5]], blade: [0.82, -0.5, 0.05], edge: [-0.1, -0.3, -0.95] }),
    k(0.44, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.12, 0.09], twist: 42, lean: 22, head: -8, R: [[0.1, -0.62, 0.78], [0.7, -0.5, 0.5]], blade: [0.84, -0.48, 0], edge: [-0.1, -0.3, -0.95] }),
    k(0.7, HEAVY),
  ],
  // back across from the left
  Heavy_2: [
    k(0, HEAVY),
    k(0.13, { ...HEAVY, twist: 46, lean: 10, R: [[0.12, -0.55, 0.83], [0.82, -0.1, 0.45]], blade: [0.86, -0.1, -0.45], edge: [0.45, 0.1, 0.88] }),
    k(0.19, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.09, 0.05], twist: 20, lean: 12, R: [[-0.02, -0.35, 0.93], [0.55, -0.05, 0.83]], blade: [0.74, 0, 0.66], edge: [-0.66, 0.1, 0.74] }),
    k(0.24, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.1, 0.09], twist: -10, lean: 13, R: [[-0.2, -0.15, 0.96], [0.2, 0, 0.98]], blade: [0.02, 0.06, 1], edge: [-1, 0.15, 0] }),
    k(0.34, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.09, 0.09], twist: -46, lean: 6, R: [[-0.42, 0, 0.9], [0, 0.35, 0.94]], blade: [-0.88, 0.44, 0.1], edge: [-0.2, -0.1, -0.97] }),
    k(0.44, { ...HEAVY, ...BACK_FOOT, hips: [0, -0.08, 0.08], twist: -42, lean: 5, R: [[-0.4, -0.05, 0.91], [0.05, 0.3, 0.95]], blade: [-0.84, 0.52, 0.12], edge: [-0.2, -0.1, -0.97] }),
    k(0.7, HEAVY),
  ],
  // everything from overhead
  Heavy_3: [
    k(0, HEAVY),
    k(0.16, { ...HEAVY, ...OVERHEAD[0] }),
    k(0.22, { ...HEAVY, ...OVERHEAD[1] }),
    k(0.28, { ...HEAVY, ...OVERHEAD[2] }),
    k(0.46, { ...HEAVY, ...OVERHEAD[3] }),
    k(0.8, HEAVY),
  ],

  Pole_Idle: breathe(k, POLE),
  Pole_1: [
    k(0, POLE),
    k(0.11, { ...POLE, hips: [0, -0.1, -0.06], twist: 28, lean: 4, R: [[-0.2, -0.95, 0.05], [0.05, 0.1, 0.99]], blade: ahead(28, 0.05) }),
    k(0.19, { ...POLE, ...RIGHT_LEAD, hips: [0, -0.13, 0.14], twist: 46, lean: 14, head: -6, R: [[-0.5, -0.12, 0.86], ahead(46, 0.04)], blade: ahead(46, 0) }),
    k(0.28, { ...POLE, ...RIGHT_LEAD, hips: [0, -0.13, 0.14], twist: 45, lean: 14, head: -6, R: [[-0.5, -0.14, 0.86], ahead(45, 0.02)], blade: ahead(45, 0) }),
    k(0.54, POLE),
  ],
  Pole_2: [
    k(0, POLE),
    k(0.11, { ...POLE, twist: -38, lean: 2, R: [[-0.45, -0.45, 0.77], [0.05, 0.1, 0.99]], blade: [-0.86, 0.2, -0.1], edge: [0.1, -0.1, 0.99] }),
    k(0.19, { ...POLE, ...RIGHT_LEAD, hips: [0, -0.11, 0.08], twist: 8, lean: 12, R: [[-0.2, -0.3, 0.93], [0.15, -0.05, 0.98]], blade: [0, 0, 1], edge: [1, -0.1, 0] }),
    k(0.29, { ...POLE, ...RIGHT_LEAD, hips: [0, -0.11, 0.09], twist: 42, lean: 14, R: [[0, -0.5, 0.86], [0.5, -0.2, 0.84]], blade: [0.88, -0.2, 0.42], edge: [0.4, -0.1, -0.9] }),
    k(0.56, POLE),
  ],
  Pole_3: [
    k(0, POLE),
    k(0.13, { ...POLE, ...OVERHEAD[0], blade: [0, 0.75, -0.66], edge: [0, 0.66, 0.75] }),
    k(0.19, { ...POLE, ...OVERHEAD[1], ...RIGHT_LEAD }),
    k(0.24, { ...POLE, ...OVERHEAD[2], ...RIGHT_LEAD }),
    k(0.36, { ...POLE, ...OVERHEAD[3], ...RIGHT_LEAD }),
    k(0.68, POLE),
  ],

  Dagger_Idle: breathe(k, DAGGER),
  // right thrust
  Dagger_1: [
    k(0, DAGGER),
    k(0.05, { ...DAGGER, twist: -30, R: [[-0.5, -0.6, -0.5], [0.05, 0.1, 0.99]], blade: [0.2, 0.05, 1] }),
    k(0.1, { ...DAGGER, ...BACK_FOOT, hips: [0, -0.14, 0.15], twist: 30, lean: 20, R: [[-0.4, -0.05, 0.92], ahead(30, 0.02)], blade: ahead(30, 0), L: [[0.6, -0.65, -0.35], [0.1, -0.1, 0.99]] }),
    k(0.17, { ...DAGGER, ...BACK_FOOT, hips: [0, -0.14, 0.14], twist: 28, lean: 19, R: [[-0.4, -0.08, 0.92], ahead(28, 0)], blade: ahead(28, 0), L: [[0.6, -0.65, -0.35], [0.1, -0.1, 0.99]] }),
    k(0.36, DAGGER),
  ],
  // the left blade follows, cutting from left to right
  Dagger_2: [
    k(0, DAGGER),
    k(0.05, { ...DAGGER, twist: 36, L: [[0.85, -0.1, 0.3], [0.75, 0.25, 0.6]], gripL: [[0.8, 0.25, 0.1], [0.2, 0, 0.95]] }),
    k(0.1, { ...DAGGER, ...RIGHT_LEAD, hips: [0, -0.14, 0.13], twist: -6, lean: 18, L: [[0.3, -0.1, 0.95], [0.1, 0.05, 0.99]], gripL: [[0.1, 0.05, 1], [-1, 0.1, 0]], R: [[-0.6, -0.65, -0.35], [-0.1, -0.1, 0.99]] }),
    k(0.17, { ...DAGGER, ...RIGHT_LEAD, hips: [0, -0.14, 0.12], twist: -40, lean: 17, L: [[-0.05, -0.4, 0.9], [-0.8, -0.1, 0.55]], gripL: [[-0.9, -0.1, 0.3], [-0.3, 0, -0.95]], R: [[-0.6, -0.65, -0.35], [-0.1, -0.1, 0.99]] }),
    k(0.36, DAGGER),
  ],
  // a full spin with both blades out: two cuts
  Dagger_3: [
    k(0, DAGGER),
    k(0.05, { ...DAGGER, hips: [0, -0.17, 0], twist: -34, lean: 20 }),
    ...[0.09, 0.13, 0.17].map((t, i) => k(t, { ...DAGGER, ...FLUNG, hips: [0, -0.1 + 0.03 * i, 0.08], yaw: 120 * (i + 1), twist: -10, lean: 10 })),
    k(0.25, { ...DAGGER, ...FLUNG, ...BACK_FOOT, hips: [0, -0.18, 0.12], yaw: 372, lean: 24, twist: 0, head: -14 }),
    k(0.5, { ...DAGGER, yaw: 360 }),
  ],

  // ---- Assassin skills
  // Moon Fang: a flat rush with the blades trailing, then the held follow-through
  Dagger_Fang: [
    k(0, { ...DAGGER, hips: [0, -0.18, 0], lean: 34, head: -24 }),
    k(0.05, { ...DAGGER, ...BACK_FOOT, ...TRAILING, hips: [0, -0.2, 0.12], lean: 46, twist: 0, head: -34 }),
    k(0.15, { ...DAGGER, ...BACK_FOOT, ...TRAILING, hips: [0, -0.21, 0.12], lean: 44, twist: 0, head: -32 }),
    k(0.21, { ...DAGGER, ...BACK_FOOT, ...FLUNG, hips: [0, -0.24, 0.1], lean: 22, twist: 26, head: -6 }),
    k(0.44, { ...DAGGER, ...BACK_FOOT, ...FLUNG, hips: [0, -0.25, 0.1], lean: 24, twist: 28, head: 6 }),
    k(0.62, DAGGER),
  ],
  // blades crossed upright before the face
  Dagger_Seal: [
    k(0, DAGGER),
    k(0.09, { ...DAGGER, ...CROSSED, hips: [0, -0.12, 0], lean: 10, twist: 0, head: 6 }),
    k(0.3, { ...DAGGER, ...CROSSED, hips: [0, -0.15, 0], lean: 14, twist: 0, head: 8 }),
    k(0.5, DAGGER),
  ],
  // back in the world on one knee, dead still; then the blades snap apart
  Dagger_Sheathe: [
    k(0, { ...DAGGER, ...BACK_FOOT, ...CROSSED, hips: [0, -0.27, 0.06], lean: 26, twist: 0, head: 12 }),
    k(0.33, { ...DAGGER, ...BACK_FOOT, ...CROSSED, hips: [0, -0.28, 0.06], lean: 28, twist: 0, head: 14 }),
    k(0.39, { ...DAGGER, ...BACK_FOOT, ...FLUNG, hips: [0, -0.2, 0.08], lean: 10, twist: 0, head: -4 }),
    k(0.62, { ...DAGGER, ...BACK_FOOT, ...FLUNG, hips: [0, -0.2, 0.08], lean: 10, twist: 0, head: -2 }),
    k(0.85, DAGGER),
  ],

  Fist_Idle: breathe(k, FIST, 0.02),
  Fist_1: [
    k(0, FIST),
    k(0.08, { ...FIST, hips: [0, -0.09, 0.08], twist: -40, lean: 13, L: [[0.6, 0, 0.8], ahead(-40, 0.06)], gripL: [[-0.5, 0.8, 0.3], ahead(-40, 0.06)] }),
    k(0.13, { ...FIST, hips: [0, -0.09, 0.08], twist: -38, lean: 13, L: [[0.6, -0.02, 0.8], ahead(-38, 0.05)], gripL: [[-0.5, 0.8, 0.3], ahead(-38, 0.05)] }),
    k(0.3, FIST),
  ],
  Fist_2: [
    k(0, FIST),
    k(0.09, { ...FIST, ...BACK_FOOT, hips: [0, -0.11, 0.13], twist: 40, lean: 17, R: [[-0.6, 0, 0.8], ahead(40, 0.06)], blade: [0.5, 0.8, 0.3], edge: ahead(40, 0.06) }),
    k(0.15, { ...FIST, ...BACK_FOOT, hips: [0, -0.11, 0.13], twist: 38, lean: 17, R: [[-0.6, -0.02, 0.8], ahead(38, 0.05)], blade: [0.5, 0.8, 0.3], edge: ahead(38, 0.05) }),
    k(0.32, FIST),
  ],
  // uppercut off the back leg
  Fist_3: [
    k(0, FIST),
    k(0.07, { ...FIST, hips: [0, -0.2, 0.02], twist: -36, lean: 22, R: [[-0.45, -0.88, 0.1], [0, -0.35, 0.94]], blade: [0.2, 0.9, 0.35], edge: [0, -0.35, 0.94] }),
    k(0.14, { ...FIST, ...BACK_FOOT, hips: [0, -0.02, 0.13], twist: 34, lean: -4, head: -4, R: [[-0.35, 0, 0.94], [-0.05, 0.95, 0.3]], blade: [0.5, 0.25, -0.83], edge: [-0.05, 0.95, 0.3] }),
    k(0.22, { ...FIST, ...BACK_FOOT, hips: [0, 0, 0.12], twist: 38, lean: -7, head: -4, R: [[-0.3, 0.35, 0.89], [0, 0.99, 0.1]], blade: [0.5, 0.1, -0.86], edge: [0, 0.99, 0.1] }),
    k(0.44, FIST),
  ],

  Bow_Idle: breathe(k, BOW),
  // starts at full draw because the arrow leaves on the key press; the rest is reload
  Bow_Shoot: [
    k(0, { ...BOW, ...AIM }),
    k(0.05, { ...BOW, ...AIM, R: [[-0.85, 0.1, -0.5], [-0.35, 0.5, -0.79]], edge: [-0.35, 0.5, -0.79] }),
    k(0.2, { ...BOW, ...AIM, R: [[-0.6, 0.55, 0.2], [0.3, 0.6, -0.74]], edge: [0.3, 0.6, -0.74], blade: [0.5, 0.5, 0.6] }),
    k(0.31, { ...BOW, ...AIM, R: [[0.1, -0.15, 0.98], [0.95, 0.1, 0.3]], edge: [0.95, 0.1, 0.3] }),
    k(0.42, { ...BOW, ...AIM }),
    k(0.72, BOW),
  ],
  // a snap shot: bow canted, weight already moving forward
  Bow_Shoot2: [
    k(0, { ...BOW, ...AIM, ...BACK_FOOT, hips: [0, -0.1, 0.07], lean: 7, gripL: [[0.42 * ACROSS[0], 0.9, 0.42 * ACROSS[2]], ahead(SIDE)] }),
    k(0.05, { ...BOW, ...AIM, ...BACK_FOOT, hips: [0, -0.1, 0.08], lean: 8, gripL: [[0.42 * ACROSS[0], 0.9, 0.42 * ACROSS[2]], ahead(SIDE)], R: [[-0.88, -0.1, -0.46], [-0.4, 0.2, -0.88]], edge: [-0.4, 0.2, -0.88] }),
    k(0.2, { ...BOW, ...AIM, hips: [0, -0.08, 0.04], lean: 4, R: [[-0.6, 0.55, 0.2], [0.3, 0.6, -0.74]], edge: [0.3, 0.6, -0.74], blade: [0.5, 0.5, 0.6] }),
    k(0.31, { ...BOW, ...AIM, R: [[0.1, -0.15, 0.98], [0.95, 0.1, 0.3]], edge: [0.95, 0.1, 0.3] }),
    k(0.42, { ...BOW, ...AIM }),
    k(0.72, BOW),
  ],
  // Talon Shot: sunk low behind a full draw, and the string hand is thrown right back
  Bow_Shoot3: [
    k(0, { ...BOW, ...AIM, ...WIDE, hips: [0, -0.2, -0.05], lean: -5 }),
    k(0.05, { ...BOW, ...AIM, ...WIDE, hips: [0, -0.19, -0.1], lean: -10, L: [ahead(SIDE, 0.12), ahead(SIDE, 0.2)], R: [[-0.92, 0.2, -0.34], [-0.8, 0.35, -0.5]], edge: [-0.8, 0.35, -0.5] }),
    k(0.26, { ...BOW, ...AIM, ...WIDE, hips: [0, -0.18, -0.07], lean: -7, L: [ahead(SIDE, 0.05), ahead(SIDE, 0.1)], R: [[-0.94, 0.05, -0.34], [-0.85, 0.15, -0.5]], edge: [-0.85, 0.15, -0.5] }),
    k(0.42, { ...BOW, ...AIM, R: [[0.1, -0.15, 0.98], [0.95, 0.1, 0.3]], edge: [0.95, 0.1, 0.3] }),
    k(0.78, BOW),
  ],

  // ---- Ranger skills
  // Gale Volley: the bow laid flat, five arrows across it
  Bow_Gale: [
    k(0, { ...BOW, ...AIM, ...WIDE, hips: [0, -0.18, 0], lean: 8, head: -6, gripL: [ACROSS, ahead(SIDE)] }),
    k(0.05, { ...BOW, ...AIM, ...WIDE, hips: [0, -0.2, 0.02], lean: 12, head: -8, gripL: [ACROSS, ahead(SIDE)], R: [[-0.9, 0.3, -0.3], [-0.8, 0.5, -0.3]], edge: [-0.8, 0.5, -0.3] }),
    k(0.3, { ...BOW, ...AIM, ...WIDE, hips: [0, -0.19, 0.02], lean: 10, head: -8, gripL: [ACROSS, ahead(SIDE)], R: [[-0.92, 0.2, -0.33], [-0.85, 0.35, -0.4]], edge: [-0.85, 0.35, -0.4] }),
    k(0.58, BOW),
  ],
  // Hawk Vault: curled up in the backflip, then the bow arm flung out to send the hawk
  Bow_Vault: [
    k(0, { ...BOW, hips: [0, -0.2, 0], lean: 22 }),
    k(0.1, { ...BOW, hips: [0, 0, 0], lean: 34, head: 14, twist: 0, footL: [0.13, 0.42, 0.16, 20], footR: [-0.13, 0.36, 0.1, 30], R: [[-0.4, -0.5, 0.75], [0.6, 0.1, 0.78]], edge: [0.6, 0.1, 0.78] }),
    k(0.22, { ...BOW, hips: [0, 0, 0], lean: 28, head: 10, twist: 0, footL: [0.13, 0.4, 0.18, 20], footR: [-0.13, 0.34, 0.08, 30], R: [[-0.4, -0.5, 0.75], [0.6, 0.1, 0.78]], edge: [0.6, 0.1, 0.78] }),
    k(0.34, { ...BOW, ...WIDE, hips: [0, -0.26, 0], twist: 24, lean: 18, head: -10, R: [[-0.4, 0.1, 0.9], ahead(24, 0.2)], blade: [0.2, 0.9, 0.2], edge: ahead(24, 0.2), L: [[0.75, -0.6, -0.2], [0.5, -0.6, 0.3]] }),
    k(0.46, { ...BOW, ...WIDE, hips: [0, -0.24, 0], twist: 22, lean: 16, head: -10, R: [[-0.4, 0.12, 0.9], ahead(22, 0.24)], blade: [0.2, 0.9, 0.2], edge: ahead(22, 0.24), L: [[0.75, -0.6, -0.2], [0.5, -0.6, 0.3]] }),
    k(0.7, BOW),
  ],
  // Stormwing: drawn at the sky, loosed at 0.25s, then the bow swept down along the hawk's path
  Bow_Storm: [
    k(0, { ...BOW, ...AIM, ...SKYWARD, hips: [0, -0.1, 0] }),
    k(0.22, { ...BOW, ...AIM, ...SKYWARD, ...WIDE, hips: [0, -0.17, -0.05], lean: -16, head: -14 }),
    k(0.28, { ...BOW, ...AIM, ...SKYWARD, ...WIDE, hips: [0, -0.15, -0.07], lean: -20, head: -16, R: [[-0.85, -0.35, -0.4], [-0.6, -0.6, -0.5]], edge: [-0.6, -0.6, -0.5] }),
    k(0.42, { ...BOW, ...AIM, ...BACK_FOOT, hips: [0, -0.18, 0.1], lean: 14, head: -8, L: [ahead(SIDE, 0.05), ahead(SIDE, 0.08)], R: [[-0.9, -0.1, -0.4], [-0.85, 0.05, -0.5]], edge: [-0.85, 0.05, -0.5] }),
    k(0.6, { ...BOW, ...AIM, ...BACK_FOOT, hips: [0, -0.17, 0.09], lean: 12, head: -7, L: [ahead(SIDE, 0), ahead(SIDE, 0.04)], R: [[-0.9, -0.15, -0.4], [-0.85, 0, -0.5]], edge: [-0.85, 0, -0.5] }),
    k(0.9, BOW),
  ],

  Staff_Idle: breathe(k, STAFF),
  Staff_Shoot: [
    k(0, { ...STAFF, twist: -24, lean: -2, R: [[-0.6, -0.4, 0.1], [0.05, 0.6, 0.8]], blade: [-0.1, 0.95, -0.3] }),
    k(0.07, { ...STAFF, ...BACK_FOOT, hips: [0, -0.09, 0.1], twist: 22, lean: 14, R: [[-0.4, -0.1, 0.91], ahead(22, 0.08)], blade: ahead(22, 1.1), edge: ahead(22, -0.9), L: [[0.6, -0.7, -0.3], [0.4, -0.6, 0.69]] }),
    k(0.2, { ...STAFF, ...BACK_FOOT, hips: [0, -0.09, 0.09], twist: 20, lean: 12, R: [[-0.4, -0.12, 0.91], ahead(20, 0.06)], blade: ahead(20, 1.2), edge: ahead(20, -0.8), L: [[0.6, -0.7, -0.3], [0.4, -0.6, 0.69]] }),
    k(0.46, STAFF),
  ],
  Staff_Raise: [
    k(0, STAFF),
    k(0.2, { ...STAFF, hips: [0, -0.04, 0], lean: -8, head: -12, R: [[-0.45, 0.7, 0.55], [-0.1, 0.95, 0.3]], blade: [0, 0.98, 0.2], edge: [0, -0.2, 0.98], L: [[0.75, -0.5, 0.4], [0.5, 0.05, 0.87]] }),
    k(0.36, { ...STAFF, hips: [0, -0.05, 0], lean: -11, head: -14, R: [[-0.42, 0.78, 0.45], [-0.1, 0.97, 0.2]], blade: [0, 0.98, 0.15], edge: [0, -0.15, 0.98], L: [[0.8, -0.35, 0.4], [0.55, 0.2, 0.8]] }),
    k(0.56, STAFF),
  ],

  // the staff comes back across the body
  Staff_Shoot2: [
    k(0, { ...STAFF, twist: 26, lean: 2, R: [[0.35, -0.3, 0.88], [0.7, 0.3, 0.6]], blade: [0.5, 0.85, -0.1] }),
    k(0.07, { ...STAFF, ...BACK_FOOT, hips: [0, -0.08, 0.09], twist: -18, lean: 12, R: [[-0.62, -0.1, 0.78], ahead(-18, 0.08)], blade: [-0.1, 0.8, 0.6], edge: [0, -0.6, 0.8], L: [[0.7, -0.6, 0.2], [0.5, -0.3, 0.8]] }),
    k(0.2, { ...STAFF, ...BACK_FOOT, hips: [0, -0.08, 0.08], twist: -22, lean: 11, R: [[-0.7, -0.12, 0.7], ahead(-22, 0.06)], blade: [-0.2, 0.82, 0.55], edge: [0, -0.55, 0.82], L: [[0.7, -0.6, 0.2], [0.5, -0.3, 0.8]] }),
    k(0.46, STAFF),
  ],
  // overhead, off the front foot
  Staff_Shoot3: [
    k(0, { ...STAFF, hips: [0, 0, -0.03], twist: -10, lean: -12, head: 0, R: [[-0.3, 0.85, 0.3], [0.1, 0.9, -0.3]], blade: [0, 0.7, -0.7], edge: [0, 0.7, 0.7], L: [[0.6, 0.3, 0.7], [0.3, 0.5, 0.8]] }),
    k(0.08, { ...STAFF, ...BACK_FOOT, hips: [0, -0.15, 0.13], twist: 14, lean: 26, head: -14, R: [[-0.3, -0.12, 0.95], ahead(14, -0.05)], blade: ahead(14, 0.45), edge: ahead(14, -2), L: [[0.7, -0.4, -0.5], [0.6, -0.5, -0.3]] }),
    k(0.26, { ...STAFF, ...BACK_FOOT, hips: [0, -0.16, 0.13], twist: 14, lean: 27, head: -15, R: [[-0.3, -0.18, 0.94], ahead(14, -0.1)], blade: ahead(14, 0.35), edge: ahead(14, -2.4), L: [[0.7, -0.4, -0.5], [0.6, -0.5, -0.3]] }),
    k(0.56, STAFF),
  ],

  // ---- Mage skills
  // Comet Lance: drawn to the hip, then the staff thrust out level like a spear
  Staff_Lance: [
    k(0, { ...STAFF, twist: -30, R: [[-0.55, -0.7, -0.2], [-0.2, -0.2, 0.96]], blade: ahead(-30, 0.35), edge: [0, -1, 0.3] }),
    k(0.05, { ...STAFF, ...BACK_FOOT, hips: [0, -0.14, -0.02], twist: -44, lean: 6, R: [[-0.6, -0.55, -0.55], ahead(-44, 0.05)], blade: ahead(-44, 0.12), edge: [0, -1, 0.1], L: [[0.35, -0.15, 0.92], ahead(-44, 0.3)] }),
    k(0.12, { ...STAFF, ...BACK_FOOT, hips: [0, -0.17, 0.14], twist: 34, lean: 20, head: -10, R: [[-0.5, -0.05, 0.86], ahead(34, 0.05)], blade: ahead(34, 0.08), edge: [0, -1, 0.08], L: [[0.8, -0.35, -0.5], [0.7, -0.2, -0.6]] }),
    k(0.34, { ...STAFF, ...BACK_FOOT, hips: [0, -0.18, 0.13], twist: 32, lean: 19, head: -9, R: [[-0.5, -0.08, 0.86], ahead(32, 0.02)], blade: ahead(32, 0.12), edge: [0, -1, 0.12], L: [[0.8, -0.35, -0.5], [0.7, -0.2, -0.6]] }),
    k(0.6, STAFF),
  ],
  // Mirror Rift: the free palm pushes the mirror away as she slides back
  Staff_Mirror: [
    k(0, { ...STAFF, lean: -6, L: [[0.3, -0.2, 0.93], [-0.1, 0.8, 0.6]] }),
    k(0.05, { ...STAFF, ...BACK_FOOT, hips: [0, -0.16, -0.06], twist: -26, lean: -10, head: 4, L: [[0.4, 0.08, 0.91], [0, 0.95, 0.3]], R: [[-0.7, -0.4, -0.5], [-0.6, -0.1, -0.3]], blade: [-0.35, 0.9, -0.25] }),
    k(0.24, { ...STAFF, ...BACK_FOOT, hips: [0, -0.17, -0.05], twist: -24, lean: -8, head: 4, L: [[0.4, 0.05, 0.91], [0, 0.95, 0.3]], R: [[-0.7, -0.4, -0.5], [-0.6, -0.1, -0.3]], blade: [-0.35, 0.9, -0.25] }),
    k(0.46, STAFF),
  ],
  // Falling Sky: the staff held up to call the star, hauled down as it lands at 1.1s
  Staff_Star: [
    k(0, STAFF),
    k(0.16, { ...STAFF, hips: [0, 0, 0], lean: -14, head: -22, twist: 0, R: [[-0.3, 0.88, 0.35], [-0.05, 0.97, 0.2]], blade: [0, 0.99, 0.1], edge: [0, -0.1, 0.99], L: [[0.55, 0.7, 0.45], [0.3, 0.9, 0.3]] }),
    k(0.94, { ...STAFF, hips: [0, 0.02, -0.03], lean: -20, head: -26, twist: -4, R: [[-0.3, 0.92, 0.2], [-0.05, 0.99, 0.05]], blade: [0, 0.96, -0.25], edge: [0, 0.25, 0.96], L: [[0.6, 0.74, 0.3], [0.3, 0.93, 0.2]] }),
    k(1.06, { ...STAFF, ...BACK_FOOT, hips: [0, -0.22, 0.12], lean: 32, head: -20, twist: 4, R: [[-0.25, -0.3, 0.92], ahead(4, -0.3)], blade: ahead(4, 0.15), edge: [0, -1, 0.15], L: [[0.6, -0.5, -0.5], [0.5, -0.6, -0.4]] }),
    k(1.24, { ...STAFF, ...BACK_FOOT, hips: [0, -0.23, 0.12], lean: 33, head: -20, twist: 4, R: [[-0.25, -0.34, 0.9], ahead(4, -0.32)], blade: ahead(4, 0.1), edge: [0, -1, 0.1], L: [[0.6, -0.5, -0.5], [0.5, -0.6, -0.4]] }),
    k(1.55, STAFF),
  ],

  Wand_Idle: breathe(k, WAND),
  Wand_Shoot: [
    k(0, { ...WAND, twist: -22, R: [[-0.5, -0.45, 0.4], [0, 0.95, 0.2]], blade: [-0.1, 0.8, -0.6], edge: [0, 0.6, 0.8] }),
    k(0.06, { ...WAND, ...BACK_FOOT, hips: [0, -0.08, 0.08], twist: 20, lean: 11, R: [[-0.4, -0.08, 0.91], ahead(20, 0.05)], blade: ahead(20, 0.08), edge: [0, -1, 0.1] }),
    k(0.15, { ...WAND, ...BACK_FOOT, hips: [0, -0.08, 0.07], twist: 18, lean: 10, R: [[-0.4, -0.12, 0.91], ahead(18, 0)], blade: ahead(18, 0), edge: [0, -1, 0] }),
    k(0.34, WAND),
  ],
  Wand_Shoot2: [
    k(0, { ...WAND, twist: 24, R: [[0.4, -0.3, 0.86], [0.6, 0.6, 0.5]], blade: [0.8, 0.6, 0.1], edge: [0, -0.2, 1] }),
    k(0.06, { ...WAND, ...BACK_FOOT, hips: [0, -0.07, 0.07], twist: -16, lean: 9, R: [[-0.65, -0.05, 0.76], ahead(-16, 0.1)], blade: ahead(-16, 0.1), edge: [0, -1, 0.1] }),
    k(0.15, { ...WAND, ...BACK_FOOT, hips: [0, -0.07, 0.06], twist: -20, lean: 8, R: [[-0.72, -0.08, 0.68], ahead(-20, 0.05)], blade: ahead(-20, 0.05), edge: [0, -1, 0.05] }),
    k(0.34, WAND),
  ],
  Wand_Shoot3: [
    k(0, { ...WAND, twist: -10, lean: -8, R: [[-0.3, 0.8, 0.4], [0, 0.95, -0.2]], blade: [0, 0.6, -0.8], edge: [0, 0.8, 0.6] }),
    k(0.07, { ...WAND, ...BACK_FOOT, hips: [0, -0.13, 0.12], twist: 16, lean: 20, head: -10, R: [[-0.35, -0.12, 0.93], ahead(16, -0.02)], blade: ahead(16, 0.02), edge: [0, -1, 0] }),
    k(0.2, { ...WAND, ...BACK_FOOT, hips: [0, -0.13, 0.11], twist: 14, lean: 19, head: -10, R: [[-0.35, -0.16, 0.92], ahead(14, -0.06)], blade: ahead(14, -0.02), edge: [0, -1, 0] }),
    k(0.42, WAND),
  ],
})

/** Upper bodies laid over the Walk / Run gaits. An arm left out keeps swinging. */
const SHOULDERED = { two: 1, gap: 0.1, stow: 1, tilt: 0, R: [[-0.3, -0.8, 0.52], [0.25, 0.75, 0.6]], blade: [-0.32, 0.5, -0.8], edge: [-0.1, 0.8, 0.6] }
const TRAILED = { stow: 1, tilt: 0, R: [[-0.35, -0.92, -0.1], [-0.15, -0.6, 0.78]], blade: [-0.1, 0.35, 0.93], edge: [0, -0.93, 0.35] }
const UPRIGHT = { tilt: 0, R: [[-0.42, -0.85, 0.3], [-0.15, -0.1, 0.98]], blade: [-0.1, 0.97, 0.22], edge: [0, -0.22, 0.97] }
const SLUNG = { L: [[0.38, -0.88, 0.1], [0.1, -0.55, 0.83]], gripL: [[0.2, 0.55, 0.8], [0, -0.83, 0.55]] }
const SWEPT = {
  tilt: 0.25, R: [[-0.5, -0.65, -0.57], [-0.35, -0.6, -0.72]], blade: [-0.35, 0.1, -0.93], edge: [-0.2, -0.95, 0],
  L: [[0.5, -0.65, -0.57], [0.35, -0.6, -0.72]], gripL: [[0.35, 0.1, -0.93], [0.2, -0.95, 0]],
}
export const weaponGaits = {
  Heavy_Walk: ['Walk', SHOULDERED], Heavy_Run: ['Run', SHOULDERED],
  Pole_Walk: ['Walk', TRAILED], Pole_Run: ['Run', TRAILED],
  Staff_Walk: ['Walk', UPRIGHT], Staff_Run: ['Run', UPRIGHT],
  Bow_Walk: ['Walk', SLUNG], Bow_Run: ['Run', SLUNG],
  Dagger_Run: ['Run', SWEPT],
}

/** Arms while moving, one set per weapon type (`--gaits` mode). Blades swing the plain sword arm. */
export const gaitArms = {
  Blade: {},
  Heavy: SHOULDERED,
  Pole: TRAILED,
  Staff: UPRIGHT,
  Bow: SLUNG,
  Dagger: SWEPT,
  // loose guard: fists up, elbows in
  Fist: {
    tilt: 0, R: [[-0.32, -0.92, 0.05], [0.1, 0.45, 0.89]], blade: [0.35, 0.8, -0.45], edge: [0.1, 0.45, 0.89],
    L: [[0.32, -0.9, 0.2], [-0.1, 0.5, 0.86]], gripL: [[-0.35, 0.8, -0.45], [-0.1, 0.5, 0.86]],
  },
  // wand held ready, the free arm swings
  Wand: { tilt: 0.35, R: [[-0.34, -0.92, 0.12], [-0.05, 0.05, 1]], blade: [0.02, 0.7, 0.72], edge: [0, -0.72, 0.7] },
}
