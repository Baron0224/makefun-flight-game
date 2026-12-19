// The three courier contracts as small state machines. Each one watches the
// plane (and, for cargo, the falling crate) and reports progress, success or
// failure as flags the main loop turns into banners, sounds and end screens.

import { PLANE } from './config.js';
import { EVENT_CRASH, EVENT_TOUCHDOWN, createCrateState, predictDrop, stepCratePhysics } from './flight-model.js';
import { CARGO_TARGET, buildRingCourse, groundHeightAt } from './world.js';

export const MISSION_RING = 'ring';
export const MISSION_CARGO = 'cargo';
export const MISSION_LANDING = 'landing';

export const MEVENT_RING_PASSED = 1;
export const MEVENT_WON = 2;
export const MEVENT_LOST = 4;
export const MEVENT_CRATE_AWAY = 8;
export const MEVENT_CRATE_DOWN = 16;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Where each contract begins: rings start airborne, cargo starts on the strip. */
export function missionStart(kind) {
  if (kind === MISSION_RING) return { x: 0, y: 60, alt: 110, heading: 0, speed: 54, throttle: 0.66, airborne: true };
  if (kind === MISSION_CARGO) return { x: 0, y: -420, alt: PLANE.gearHeight, heading: 0, speed: 0, throttle: 0, airborne: false };
  return { x: 60, y: -2600, alt: 210, heading: 0.02, speed: 46, throttle: 0.4, airborne: true };
}

export function createMission(kind) {
  return {
    kind,
    time: 0,
    done: false,
    won: false,
    score: 0,
    breakdown: [],
    grade: '',
    message: '',
    rings: kind === MISSION_RING ? buildRingCourse() : [],
    nextRing: 0,
    prevSide: 0,
    crate: { state: 'carried', x: 0, y: 0, alt: 0, vx: 0, vy: 0, vz: 0, age: 0, distance: -1 },
    approach: { sink: 0, speed: 0, offset: 0, quality: 0 },
    touchdown: null,
  };
}

/** The point the HUD arrow should point at right now. */
export function objectivePoint(mission, plane) {
  if (mission.kind === MISSION_RING) {
    const ring = mission.rings[mission.nextRing];
    return ring ? { x: ring.x, y: ring.y, alt: ring.alt, label: `RING ${mission.nextRing + 1}` } : null;
  }
  if (mission.kind === MISSION_CARGO) {
    return { x: CARGO_TARGET.x, y: CARGO_TARGET.y, alt: groundHeightAt(CARGO_TARGET.x, CARGO_TARGET.y), label: 'DROP ZONE' };
  }
  return { x: 0, y: -RUNWAY_AIM_Y, alt: 0, label: 'RUNWAY' };
}

const RUNWAY_AIM_Y = 300; // aim point is y = -300, the touchdown zone

/** Signed distance of the plane from a ring's plane: sign flips on crossing. */
export function ringPlaneSide(plane, ring) {
  const nx = Math.sin(ring.heading);
  const ny = Math.cos(ring.heading);
  return (plane.x - ring.x) * nx + (plane.y - ring.y) * ny;
}

/** True when the plane is inside the ring's hoop (used at the crossing step). */
export function insideRing(plane, ring) {
  const rx = Math.cos(ring.heading);
  const ry = -Math.sin(ring.heading);
  const lateral = (plane.x - ring.x) * rx + (plane.y - ring.y) * ry;
  const vertical = plane.alt - ring.alt;
  return lateral * lateral + vertical * vertical <= ring.radius * ring.radius;
}

/** Let the crate go: it inherits the plane's velocity, then falls on its own. */
export function releaseCrate(mission, plane) {
  const crate = mission.crate;
  if (crate.state !== 'carried') return false;
  Object.assign(crate, createCrateState(plane));
  crate.state = 'falling';
  return true;
}

/**
 * Settle a finished contract: the base lines the flying earned, plus the
 * decisions around it — fuel kept in reserve pays, airframe damage costs.
 * The settlement screen shows every line, so a score is never a mystery.
 */
function finalizeScore(mission, plane, baseLines) {
  const lines = [...baseLines];
  let total = lines.reduce((sum, line) => sum + line.points, 0);
  if (mission.won) {
    const fuelBonus = Math.min(200, Math.round(plane.fuel) * 2);
    if (fuelBonus > 0) {
      lines.push({ label: `Fuel to spare (${Math.round(plane.fuel)} left)`, points: fuelBonus });
      total += fuelBonus;
    }
  }
  const damageCost = Math.round(plane.damage) * 3;
  if (damageCost > 0) {
    lines.push({ label: `Airframe damage ${Math.round(plane.damage)}%`, points: -damageCost });
    total -= damageCost;
  }
  mission.score = Math.max(0, total);
  mission.breakdown = lines;
  mission.grade = !mission.won ? '—' : mission.score >= 1400 ? 'S' : mission.score >= 1100 ? 'A' : mission.score >= 800 ? 'B' : 'C';
}

function stepCrate(mission, plane, dt) {
  const crate = mission.crate;
  if (crate.state !== 'falling') return 0;
  if (!stepCratePhysics(crate, dt, groundHeightAt)) return 0;
  crate.state = 'landed';
  crate.distance = Math.hypot(crate.x - CARGO_TARGET.x, crate.y - CARGO_TARGET.y);
  const inside = crate.distance <= CARGO_TARGET.radius;
  mission.won = inside;
  mission.done = true;
  const accuracy = inside ? Math.round(1000 - (crate.distance / CARGO_TARGET.radius) * 550) : Math.round(clamp(300 - crate.distance, 0, 300));
  finalizeScore(mission, plane, [
    { label: inside ? `Drop accuracy (${Math.round(crate.distance)} m from the mark)` : `Near miss (${Math.round(crate.distance)} m out)`, points: accuracy },
  ]);
  mission.message = inside ? 'Crate on the mark!' : `Crate down ${Math.round(crate.distance)} m out`;
  return MEVENT_CRATE_DOWN | (inside ? MEVENT_WON : MEVENT_LOST);
}

/** Live approach quality 0..1 for the landing HUD: gentle, slow, centred. */
export function approachQuality(plane) {
  const sink = clamp(1 - Math.abs(Math.min(0, plane.vspeed)) / 5.6, 0, 1);
  const speed = clamp(1 - Math.abs(plane.speed - 36) / 34, 0, 1);
  const centred = clamp(1 - Math.abs(plane.x) / 90, 0, 1);
  return sink * 0.45 + speed * 0.3 + centred * 0.25;
}

/**
 * Advance the active contract one step. `flightEvents` are the EVENT_* flags
 * stepPlane just returned; `dropPressed` is this step's cargo release input.
 */
export function updateMission(mission, plane, dt, flightEvents, dropPressed) {
  if (mission.done) return 0;
  mission.time += dt;
  let events = 0;

  if (flightEvents & EVENT_CRASH) {
    mission.done = true;
    mission.won = false;
    mission.message = 'The courier is down.';
    finalizeScore(mission, plane, [{ label: 'Contract lost with the aircraft', points: mission.score }]);
    return MEVENT_LOST;
  }

  if (mission.kind === MISSION_RING) {
    const ring = mission.rings[mission.nextRing];
    if (ring) {
      const side = ringPlaneSide(plane, ring);
      const crossed = mission.prevSide < 0 && side >= 0;
      if (crossed && insideRing(plane, ring)) {
        ring.passed = true;
        mission.nextRing += 1;
        mission.score += 120;
        events |= MEVENT_RING_PASSED;
        if (mission.nextRing >= mission.rings.length) {
          mission.done = true;
          mission.won = true;
          const timeBonus = Math.max(0, 600 - Math.round(mission.time) * 4);
          finalizeScore(mission, plane, [
            { label: `Rings threaded ${mission.nextRing}/${mission.rings.length} × 120`, points: mission.nextRing * 120 },
            { label: `Course time ${formatTime(mission.time)}`, points: timeBonus },
          ]);
          mission.message = 'All rings threaded!';
          events |= MEVENT_WON;
        }
      } else if (crossed) {
        mission.message = 'Missed the hoop — circle back';
      }
      mission.prevSide = side;
    }
    if (!mission.done && !plane.airborne && plane.speed < 2 && mission.time > 4) {
      mission.done = true;
      mission.won = false;
      finalizeScore(mission, plane, [{ label: `Rings threaded ${mission.nextRing}/${mission.rings.length} × 120`, points: mission.nextRing * 120 }]);
      mission.message = 'Down short of the course.';
      events |= MEVENT_LOST;
    }
  } else if (mission.kind === MISSION_CARGO) {
    if (dropPressed && releaseCrate(mission, plane)) events |= MEVENT_CRATE_AWAY;
    events |= stepCrate(mission, plane, dt);
    if (!mission.done && plane.fuel <= 0 && !plane.airborne && plane.speed < 2) {
      mission.done = true;
      mission.won = false;
      finalizeScore(mission, plane, [{ label: 'Crate never delivered', points: 0 }]);
      mission.message = 'Out of fuel, crate still aboard.';
      events |= MEVENT_LOST;
    }
  } else if (mission.kind === MISSION_LANDING) {
    mission.approach = { sink: plane.vspeed, speed: plane.speed, offset: plane.x, quality: approachQuality(plane) };
    if (plane.airborne && plane.y > 620 && !mission.wentAround) {
      mission.wentAround = true;
      mission.message = 'Too high to land — go around and come back';
    }
    if (flightEvents & EVENT_TOUCHDOWN && plane.lastTouchdown) {
      mission.touchdown = plane.lastTouchdown;
      const onStrip = plane.lastTouchdown.onRunway;
      mission.done = true;
      mission.won = onStrip && plane.lastTouchdown.verdict !== 'crash';
      const touchdownPoints = mission.won ? plane.lastTouchdown.score : Math.round(plane.lastTouchdown.score * 0.3);
      finalizeScore(mission, plane, [
        { label: `Touchdown: ${plane.lastTouchdown.verdict} (sink ${Math.abs(plane.lastTouchdown.vspeed).toFixed(1)} m/s, ${Math.round(Math.abs(plane.lastTouchdown.centreOffset))} m off centre)`, points: touchdownPoints },
      ]);
      mission.message = mission.won ? `Touchdown: ${plane.lastTouchdown.verdict}` : 'That was not the runway.';
      events |= mission.won ? MEVENT_WON : MEVENT_LOST;
    }
  }
  return events;
}

/** Predicted crate landing point for the HUD marker (cargo contract only). */
export function dropMarker(mission, plane) {
  if (mission.kind !== MISSION_CARGO || mission.crate.state !== 'carried' || !plane.airborne) return null;
  return predictDrop(plane, groundHeightAt);
}

/** Seconds as m:ss for timers and end screens. */
export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
