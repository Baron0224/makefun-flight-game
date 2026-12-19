// The flight model: one small courier plane, stepped in fixed slices.
// Pure arithmetic with no drawing and no browser in it, so the same code the
// game flies can be exercised headlessly. Speed, pitch and bank are the
// pilot's; lift, stall, fuel and damage are the model's answer.

import { LANDING, PLANE } from './config.js';

export const EVENT_STALL = 1;
export const EVENT_TOUCHDOWN = 2;
export const EVENT_CRASH = 4;
export const EVENT_SCRAPE = 8;
export const EVENT_FUEL_EMPTY = 16;

export const TOUCHDOWN_SMOOTH = 'smooth';
export const TOUCHDOWN_FIRM = 'firm';
export const TOUCHDOWN_HARD = 'hard';
export const TOUCHDOWN_CRASH = 'crash';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** A fresh plane: parked on the runway threshold, engine idling, tanks full. */
export function createPlane() {
  return {
    x: 0,
    y: -420,
    alt: PLANE.gearHeight,
    heading: 0, // rad, 0 = north, clockwise seen from above
    speed: 0, // m/s along the flight path
    pitch: 0, // rad, positive = nose up
    roll: 0, // rad, positive = right wing down
    throttle: 0, // 0..1
    fuel: PLANE.fuelCapacity,
    damage: 0, // 0..100; 100 is a write-off
    stalled: false,
    airborne: false,
    crashed: false,
    vspeed: 0, // m/s, positive = climbing
    lastTouchdown: null,
  };
}

/** Put the plane in the air at a chosen spot (mission starts, screenshot staging). */
export function placeAirborne(plane, spot) {
  plane.x = spot.x;
  plane.y = spot.y;
  plane.alt = spot.alt;
  plane.heading = spot.heading ?? 0;
  plane.speed = spot.speed ?? PLANE.cruiseSpeed;
  plane.pitch = spot.pitch ?? 0;
  plane.roll = spot.roll ?? 0;
  plane.throttle = spot.throttle ?? 0.62;
  plane.airborne = true;
  plane.crashed = false;
  plane.stalled = false;
  plane.vspeed = 0;
  plane.lastTouchdown = null;
}

/**
 * How much grip the controls have at this speed: mushy when slow, crisp in the
 * cruise, slightly heavy flat-out. This is why the same stick movement feels
 * different at 25 m/s and at 70 m/s.
 */
export function controlAuthority(speed) {
  return clamp(speed / 42, 0.22, 1.12);
}

/** True when the wing has let go: slow AND nose-high, not either one alone. */
export function isStalled(plane) {
  return plane.airborne && plane.speed < PLANE.stallSpeed && plane.pitch > PLANE.stallPitch;
}

/**
 * Judge a touchdown from sink rate, ground speed, bank and runway alignment.
 * Returns the verdict, the damage it costs and a 0..1000 landing score.
 */
export function scoreLanding(touch) {
  const sink = Math.abs(Math.min(0, touch.vspeed));
  const offRunway = !touch.onRunway;
  if (sink > LANDING.hardSink || touch.speed > LANDING.maxTouchdownSpeed + 22 || Math.abs(touch.roll) > 0.62) {
    return { verdict: TOUCHDOWN_CRASH, damage: 100, score: 0 };
  }
  let verdict = TOUCHDOWN_SMOOTH;
  let damage = 0;
  if (sink > LANDING.firmSink) {
    verdict = TOUCHDOWN_HARD;
    damage = 34;
  } else if (sink > LANDING.smoothSink) {
    verdict = TOUCHDOWN_FIRM;
    damage = 10;
  }
  if (touch.speed > LANDING.maxTouchdownSpeed) {
    damage += 14;
    if (verdict === TOUCHDOWN_SMOOTH) verdict = TOUCHDOWN_FIRM;
  }
  if (Math.abs(touch.roll) > LANDING.maxTouchdownRoll) {
    damage += 16;
    if (verdict === TOUCHDOWN_SMOOTH) verdict = TOUCHDOWN_HARD;
  }
  if (offRunway) damage += 22;
  const sinkScore = clamp(1 - sink / LANDING.hardSink, 0, 1) * 520;
  const speedScore = clamp(1 - Math.abs(touch.speed - 34) / 40, 0, 1) * 240;
  const centreScore = clamp(1 - Math.abs(touch.centreOffset) / LANDING.runwayHalfWidth, 0, 1) * 240;
  const score = Math.round(clamp(sinkScore + speedScore + centreScore - damage * 4, 0, 1000));
  return { verdict, damage, score: verdict === TOUCHDOWN_CRASH ? 0 : score };
}

/** The crate's fall: a short free drop, then the parachute blooms and caps the sink. */
export const CRATE = { chuteDelay: 0.8, chuteSink: 7.5, drag: 0.1, chuteDrag: 0.55 };

/** A crate just released from the plane: it inherits the plane's velocity. */
export function createCrateState(plane) {
  return {
    x: plane.x,
    y: plane.y,
    alt: plane.alt - 1,
    vx: Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch),
    vy: Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch),
    vz: plane.vspeed,
    age: 0,
  };
}

/** One step of crate physics; returns true once it rests on the ground. */
export function stepCratePhysics(crate, dt, groundAltAt) {
  crate.age += dt;
  const underChute = crate.age > CRATE.chuteDelay;
  const drag = underChute ? CRATE.chuteDrag : CRATE.drag;
  crate.vx -= crate.vx * drag * dt;
  crate.vy -= crate.vy * drag * dt;
  crate.vz -= PLANE.gravity * dt;
  if (underChute) crate.vz = Math.max(crate.vz, -CRATE.chuteSink);
  crate.x += crate.vx * dt;
  crate.y += crate.vy * dt;
  crate.alt += crate.vz * dt;
  const ground = groundAltAt(crate.x, crate.y);
  if (crate.alt > ground) return false;
  crate.alt = ground;
  return true;
}

/**
 * Where a crate released now would land, simulated with the very physics the
 * crate will fall under. Shared by the HUD drop marker, the cargo mission
 * and the headless tests, so all three agree.
 */
export function predictDrop(plane, groundAltAt) {
  const crate = createCrateState(plane);
  const dt = 1 / 30;
  for (let i = 0; i < 30 * 60; i += 1) {
    if (stepCratePhysics(crate, dt, groundAltAt)) return { x: crate.x, y: crate.y, seconds: (i + 1) * dt };
  }
  return { x: crate.x, y: crate.y, seconds: 60 };
}

/**
 * Advance the plane one fixed step.
 * controls: { pitchIn, rollIn } in -1..1, { throttleDelta } per second,
 * env: { groundAlt, onRunway, centreOffset } under the plane right now.
 * Returns EVENT_* flags for what happened this step.
 */
export function stepPlane(plane, controls, dt, env) {
  let events = 0;
  if (plane.crashed) return events;

  // Throttle lever: held keys wind it up or down; an empty tank winds it shut.
  plane.throttle = clamp(plane.throttle + (controls.throttleDelta ?? 0) * dt, 0, 1);
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - (PLANE.fuelBurnIdle + plane.throttle * PLANE.fuelBurnFull) * dt);
    if (plane.fuel === 0) events |= EVENT_FUEL_EMPTY;
  } else {
    plane.throttle = Math.max(0, plane.throttle - dt * 1.4);
  }

  const authority = controlAuthority(plane.speed);
  const stalledNow = isStalled(plane);
  if (stalledNow && !plane.stalled) events |= EVENT_STALL;
  plane.stalled = stalledNow;

  if (plane.airborne) {
    // Stick: pitch and roll chase the pilot's input at authority-scaled rates.
    const pitchTarget = stalledNow ? -0.18 : clamp(plane.pitch + controls.pitchIn * PLANE.pitchRate * authority * dt * 3.2, -PLANE.maxPitch, PLANE.maxPitch);
    plane.pitch += clamp(pitchTarget - plane.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
    const rollTarget = clamp(controls.rollIn, -1, 1) * PLANE.maxRoll;
    plane.roll += clamp(rollTarget - plane.roll, -PLANE.rollRate * authority * dt, PLANE.rollRate * authority * dt);
    // Banked lift turns the plane; the turn tightens as speed falls.
    plane.heading += (PLANE.gravity * Math.tan(plane.roll) / Math.max(plane.speed, 12)) * dt;
    // Along the flight path: thrust pushes, drag and gravity answer.
    const thrust = plane.throttle * PLANE.maxThrustAccel;
    const drag = PLANE.dragK * plane.speed * plane.speed;
    plane.speed = clamp(plane.speed + (thrust - drag - PLANE.gravity * Math.sin(plane.pitch)) * dt, 0, PLANE.maxSpeed + 14);
    // Vertical speed follows pitch, but a stalled wing stops holding the plane up.
    // In ground effect (the last few metres) the cushion of air softens the sink,
    // which is what makes a flare feel like a flare.
    const heightAboveGround = plane.alt - env.groundAlt;
    const groundEffect = heightAboveGround < 11 && plane.vspeed < 0 ? clamp(1 - heightAboveGround / 11, 0, 1) * 0.35 : 0;
    const liftFactor = stalledNow ? 0.25 : clamp(plane.speed / PLANE.stallSpeed, 0.35, 1);
    // A wing below flying speed cannot hold the plane up: sink grows as
    // lift fades, so a dead engine becomes a glide the pilot must manage
    // (nose down to buy speed back), never a hover.
    const liftSink = (1 - liftFactor) * 9;
    plane.vspeed = plane.speed * Math.sin(plane.pitch) * liftFactor - liftSink - (stalledNow ? 6.5 : 0);
    if (plane.vspeed < 0) plane.vspeed *= 1 - groundEffect;
    plane.alt += plane.vspeed * dt;
  } else {
    // On the ground: the throttle rolls her forward, pitch only bites near flying speed.
    const thrust = plane.throttle * PLANE.maxThrustAccel;
    const drag = PLANE.dragK * plane.speed * plane.speed + (plane.throttle === 0 ? 1.6 : 0.25) + (controls.brake ? 5.5 : 0);
    plane.speed = clamp(plane.speed + (thrust - drag) * dt, 0, PLANE.maxSpeed);
    plane.roll += clamp(0 - plane.roll, -dt * 2, dt * 2);
    plane.pitch = clamp(plane.pitch + controls.pitchIn * dt * 0.6, 0, 0.3);
    plane.heading += controls.rollIn * dt * clamp(plane.speed / 30, 0, 0.35);
    plane.vspeed = 0;
    if (plane.speed > PLANE.stallSpeed + 4 && plane.pitch > 0.07) {
      plane.airborne = true;
      plane.alt = env.groundAlt + PLANE.gearHeight + 0.4;
    } else {
      plane.alt = env.groundAlt + PLANE.gearHeight;
    }
  }

  plane.x += Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch) * dt;
  plane.y += Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch) * dt;

  // Ground contact: the moment that decides smooth, hard or crash.
  if (plane.airborne && plane.alt <= env.groundAlt + PLANE.gearHeight) {
    const touch = {
      vspeed: plane.vspeed,
      speed: plane.speed,
      roll: plane.roll,
      onRunway: env.onRunway,
      centreOffset: env.centreOffset,
    };
    const judged = scoreLanding(touch);
    plane.lastTouchdown = { ...touch, ...judged };
    plane.damage = clamp(plane.damage + judged.damage, 0, 100);
    plane.alt = env.groundAlt + PLANE.gearHeight;
    plane.airborne = false;
    plane.pitch = 0;
    events |= EVENT_TOUCHDOWN;
    if (judged.verdict === TOUCHDOWN_HARD) events |= EVENT_SCRAPE;
    if (judged.verdict === TOUCHDOWN_CRASH || plane.damage >= 100) {
      plane.crashed = true;
      plane.speed = 0;
      events |= EVENT_CRASH;
    }
  }
  if (!plane.airborne && plane.speed > 26 && !env.onRunway) {
    // Fast over rough ground shakes the airframe apart.
    plane.damage = clamp(plane.damage + dt * 2.2, 0, 100);
    events |= EVENT_SCRAPE;
    if (plane.damage >= 100) {
      plane.crashed = true;
      events |= EVENT_CRASH;
    }
  }
  return events;
}

/** Heading as compass degrees 0..359 for the HUD. */
export function headingDegrees(plane) {
  const deg = (plane.heading * 180) / Math.PI;
  return ((Math.round(deg) % 360) + 360) % 360;
}
