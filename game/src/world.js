// The valley the courier flies over: rolling fields, a river bend, one runway
// and the furniture of the three contracts (sky rings, a cargo target).
// Everything is a function of position and seed — no stored map — so the
// renderer, the flight model and the missions all read the same ground.

import { RING_COUNT, RING_RADIUS } from './config.js';
import { pickRange, rollingNoise, valueNoise } from './random.js';

export const RUNWAY = { halfWidth: 26, halfLength: 460, heading: 0 };
export const CARGO_TARGET = { x: 1500, y: 2600, radius: 90 };
export const WORLD_SEED = 20261219;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Distance from a point to the runway centreline segment. */
export function runwayDistance(x, y) {
  const along = clamp(y, -RUNWAY.halfLength, RUNWAY.halfLength);
  const dx = x;
  const dy = y - along;
  return Math.hypot(dx, dy);
}

/** True on the paved strip itself (the forgiving place to touch down). */
export function onRunway(x, y) {
  return Math.abs(x) <= RUNWAY.halfWidth && Math.abs(y) <= RUNWAY.halfLength;
}

/** Signed metres from the runway centreline: negative is west of it. */
export function centreOffset(x) {
  return x;
}

/**
 * Ground height in metres. Gentle farmland swells, flattened to a level apron
 * around the runway and the cargo field so takeoffs and drops read fairly.
 */
export function groundHeightAt(x, y) {
  const swell = rollingNoise(x, y, WORLD_SEED) * 46 - 14;
  const apron = clamp((runwayDistance(x, y) - 120) / 420, 0, 1);
  const field = clamp((Math.hypot(x - CARGO_TARGET.x, y - CARGO_TARGET.y) - 160) / 380, 0, 1);
  // The southern approach corridor is cleared flat, the way a real strip
  // keeps its final approach free of rising ground.
  const corridor = y < -RUNWAY.halfLength && y > -3200
    ? clamp((Math.abs(x) - 140) / 260, 0, 1)
    : 1;
  return swell * Math.min(apron, field, corridor);
}

/** The river: a lazy S-curve the fields break around. Returns 0..1 wetness. */
export function riverWetness(x, y) {
  const centre = Math.sin(y / 1400) * 900 - 700;
  const d = Math.abs(x - centre);
  return clamp(1 - d / 130, 0, 1);
}

/** Which field tint a ground point wears: 0..3, stable per 170 m parcel. */
export function fieldTint(x, y) {
  const ix = Math.floor(x / 170);
  const iy = Math.floor(y / 170);
  const n = valueNoise(ix * 13.7, iy * 13.7, 1, WORLD_SEED + 31);
  return Math.floor(n * 4) % 4;
}

/**
 * The ring course: eight gates climbing away from the runway in a lazy S,
 * each facing the previous one so a clean line flows gate to gate.
 */
export function buildRingCourse() {
  const rings = [];
  let x = 0;
  let y = 900;
  let alt = 120;
  let heading = 0;
  for (let i = 0; i < RING_COUNT; i += 1) {
    rings.push({ x, y, alt, heading, radius: RING_RADIUS, passed: false });
    heading += (i % 2 === 0 ? 1 : -1) * 0.42;
    const leg = 620 + (i % 3) * 90;
    x += Math.sin(heading) * leg;
    y += Math.cos(heading) * leg;
    alt += i % 2 === 0 ? 34 : -18;
    alt = clamp(alt, 70, 240);
  }
  return rings;
}

/** Clouds: fixed billboards the renderer parallaxes past the camera. */
export function buildClouds(random) {
  const clouds = [];
  for (let i = 0; i < 42; i += 1) {
    clouds.push({
      x: pickRange(random, -4500, 4500),
      y: pickRange(random, -4500, 4500),
      alt: pickRange(random, 320, 580),
      size: pickRange(random, 180, 500),
      shade: random(),
    });
  }
  return clouds;
}

/** Everything about the ground under a point, in one call for the stepper. */
export function groundEnvAt(x, y) {
  return {
    groundAlt: groundHeightAt(x, y),
    onRunway: onRunway(x, y),
    centreOffset: centreOffset(x),
  };
}
