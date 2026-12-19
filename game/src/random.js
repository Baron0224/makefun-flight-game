// Seeded randomness (mulberry32) plus smooth value noise built on it: the same
// seed always grows the same valley, which is what makes the screenshot
// scenes repeatable and the terrain stable between visits.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic hash of an integer lattice point, in [0, 1). */
function latticeHash(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

/** Smooth 2D value noise in [0, 1) at (x, y) for the given lattice scale. */
export function valueNoise(x, y, scale, seed) {
  const gx = x / scale;
  const gy = y / scale;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = smooth(gx - ix);
  const fy = smooth(gy - iy);
  const a = latticeHash(ix, iy, seed);
  const b = latticeHash(ix + 1, iy, seed);
  const c = latticeHash(ix, iy + 1, seed);
  const d = latticeHash(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Two-octave noise: broad swells with a finer ripple on top, still in [0, 1). */
export function rollingNoise(x, y, seed) {
  return valueNoise(x, y, 900, seed) * 0.68 + valueNoise(x, y, 260, seed + 7) * 0.32;
}

/** A random float in [lo, hi) from a seeded generator. */
export function pickRange(random, lo, hi) {
  return lo + random() * (hi - lo);
}
