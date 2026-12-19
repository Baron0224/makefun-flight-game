// The screenshot scenes behind ?shot=ring|landing|cargo|title|cockpit.
// Each one flies the real flight model forward from a fresh start, steered
// by a small autopilot (a proportional pilot that banks toward its target
// and holds a chosen altitude and speed), then freezes at a moment worth
// framing. Same seed, same frame — the scenes are honest stills of play.

import { STEP } from './config.js';
import { placeAirborne, predictDrop, stepPlane } from './flight-model.js';
import { MISSION_CARGO, MISSION_LANDING, MISSION_RING, createMission, objectivePoint, releaseCrate, ringPlaneSide, updateMission } from './missions.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './hud.js';
import { VIEW_CHASE, VIEW_COCKPIT, cameraFor, project } from './render.js';
import { groundEnvAt, groundHeightAt } from './world.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * One step of autopilot: bank toward the target point, pitch toward the
 * wanted altitude, wind the throttle toward the wanted speed. It flies the
 * same controls a player has — nothing here reaches into the model.
 */
export function autopilotControls(plane, target, wantSpeed) {
  const headingErr = wrapAngle(Math.atan2(target.x - plane.x, target.y - plane.y) - plane.heading);
  const rollIn = clamp(headingErr * 1.6, -1, 1);
  // Command a vertical speed toward the target altitude (capped so the
  // descent stays a glide, not a dive), then turn it into a pitch demand.
  const altErr = target.alt - plane.alt;
  const wantVs = clamp(altErr * 0.09, -6, 6);
  const wantPitch = clamp(Math.asin(clamp(wantVs / Math.max(plane.speed, 20), -0.32, 0.32)), -0.32, 0.32);
  const pitchIn = clamp((wantPitch - plane.pitch) * 3, -1, 1);
  const throttleDelta = clamp((wantSpeed - plane.speed) * 0.06, -0.7, 0.55);
  return { pitchIn, rollIn, throttleDelta };
}

function flySteps(plane, mission, steps, targetOf, wantSpeed) {
  for (let i = 0; i < steps; i += 1) {
    const target = targetOf(plane, mission);
    const controls = autopilotControls(plane, target, wantSpeed);
    const events = stepPlane(plane, controls, STEP, groundEnvAt(plane.x, plane.y));
    updateMission(mission, plane, STEP, events, false);
    if (mission.done) break;
  }
}

/**
 * Stage the named scene on the given plane/mission pair (both freshly made)
 * and return the screen, view and clock the frame should be drawn with.
 */
export function stageShot(name, plane, mission) {
  if (name === 'title') {
    // Parked at the threshold at dusk, contracts on show, plane large in
    // frame and angled a touch so the strip runs visibly past her.
    plane.x = -6;
    plane.y = -180;
    plane.alt = 1.6;
    plane.heading = 0.32;
    plane.speed = 0;
    plane.throttle = 0.12;
    return { screen: SCREEN_TITLE, view: VIEW_CHASE, time: 3.2, selected: 0, bigPlane: true };
  }

  if (name === 'landing') {
    const m = createMission(MISSION_LANDING);
    Object.assign(mission, m);
    placeAirborne(plane, { x: 26, y: -2400, alt: 192, heading: 0.03, speed: 47, throttle: 0.38 });
    // Fly the approach and freeze on short final: runway ahead, shadow below,
    // a touch right of centre so the strip reads beside the fuselage.
    for (let i = 0; i < 60 * 55; i += 1) {
      const controls = autopilotControls(plane, { x: 22, y: 400, alt: Math.max(20, (-300 - plane.y) * 0.09) }, 41);
      const events = stepPlane(plane, controls, STEP, groundEnvAt(plane.x, plane.y));
      updateMission(mission, plane, STEP, events, false);
      if (plane.y > -590) break;
    }
    return { screen: SCREEN_PLAY, view: VIEW_CHASE, time: 7.4, selected: 2 };
  }

  if (name === 'cargo') {
    const m = createMission(MISSION_CARGO);
    Object.assign(mission, m);
    placeAirborne(plane, { x: 1500, y: 1200, alt: 96, heading: 0, speed: 72, throttle: 0.85 });
    // Run in low and fast — the crate carries far, so the release point
    // sits well short of the zone — release when the predicted marker
    // sits on the zone (the same judgement the HUD asks of a player),
    // then dive after it and keep the best-framed moment: crate falling
    // in view, its dotted arc running down to the lit target rings, the
    // whole drop readable in one frame.
    let droppedAt = -1;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < 60 * 55; i += 1) {
      const controls = droppedAt >= 0
        ? { pitchIn: -0.85, rollIn: clamp((1500 - plane.x) * 0.004, -0.4, 0.4), throttleDelta: -0.5 }
        : autopilotControls(plane, { x: 1522, y: 2800, alt: 94 }, 72);
      const events = stepPlane(plane, controls, STEP, groundEnvAt(plane.x, plane.y));
      updateMission(mission, plane, STEP, events, false);
      if (droppedAt < 0) {
        const marker = predictDrop(plane, groundHeightAt);
        if (Math.hypot(marker.x - 1500, marker.y - 2600) < 42) {
          releaseCrate(mission, plane);
          droppedAt = i;
        }
        continue;
      }
      const cam = cameraFor(plane, VIEW_CHASE);
      const zone = project(cam, 1500, 2600, groundHeightAt(1500, 2600));
      const crateP = project(cam, mission.crate.x, mission.crate.y, mission.crate.alt);
      if (zone && crateP && mission.crate.state === 'falling') {
        // Zone rings centred low in frame, crate above them, both clear
        // of the instrument panel (which owns the bottom fifth).
        const score = Math.abs(zone.y - 470) * 1.6 + Math.abs(zone.x - 640) * 0.5 + Math.abs(crateP.y - 430) * 0.7 + Math.abs(crateP.x - 640) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          best = {
            plane: { ...plane },
            mission: { ...mission, rings: mission.rings.map((r) => ({ ...r })), crate: { ...mission.crate }, approach: { ...mission.approach } },
          };
        }
      }
      if (i - droppedAt >= 60 * 7) break;
    }
    if (best) {
      Object.assign(plane, best.plane);
      Object.assign(mission, best.mission);
    }
    return { screen: SCREEN_PLAY, view: VIEW_CHASE, time: 11.8, selected: 1 };
  }

  if (name === 'settle') {
    // Fly the whole ring course on autopilot and freeze on the settlement
    // ledger the run earns — the score breakdown a player actually sees.
    const m = createMission(MISSION_RING);
    Object.assign(mission, m);
    placeAirborne(plane, { x: 0, y: 60, alt: 112, heading: 0, speed: 55, throttle: 0.68 });
    for (let i = 0; i < 60 * 300 && !mission.done; i += 1) {
      // A tighter pilot than the framing autopilot: the hoops are 17 m
      // across, so the settle run steers straight at each centre with
      // firmer bank and altitude capture, at a cruise the tank can afford.
      const ring = mission.rings[mission.nextRing];
      let target = objectivePoint(mission, plane) || { x: plane.x, y: plane.y + 500, alt: plane.alt };
      if (ring && ringPlaneSide(plane, ring) > 50) {
        // A hoop crossed wide is behind the plane: swing back to a point
        // short of it and re-approach, the way the HUD tells a player to.
        target = { x: ring.x - Math.sin(ring.heading) * 440, y: ring.y - Math.cos(ring.heading) * 440, alt: ring.alt };
      } else if (ring) {
        target = { x: ring.x, y: ring.y, alt: ring.alt };
      }
      const headingErr = wrapAngle(Math.atan2(target.x - plane.x, target.y - plane.y) - plane.heading);
      const wantVs = clamp((target.alt - plane.alt) * 0.12, -8, 8);
      const wantPitch = clamp(Math.asin(clamp(wantVs / Math.max(plane.speed, 20), -0.35, 0.35)), -0.35, 0.35);
      const controls = {
        pitchIn: clamp((wantPitch - plane.pitch) * 3.5, -1, 1),
        rollIn: clamp(headingErr * 2.4, -1, 1),
        throttleDelta: clamp((48 - plane.speed) * 0.08, -0.7, 0.55),
      };
      const events = stepPlane(plane, controls, STEP, groundEnvAt(plane.x, plane.y));
      updateMission(mission, plane, STEP, events, false);
    }
    return { screen: SCREEN_OVER, view: VIEW_CHASE, time: 9.4, selected: 0 };
  }

  // ring (and its cockpit twin): thread the first gates, freeze banked into
  // the run at the third ring with the hoop centred ahead.
  const m = createMission(MISSION_RING);
  Object.assign(mission, m);
  placeAirborne(plane, { x: 0, y: 60, alt: 112, heading: 0, speed: 55, throttle: 0.68 });
  // Fly the course for real, remembering the best-framed moment on the run
  // at the third ring (close, lined up, banked); freeze on that flown state.
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < 60 * 60; i += 1) {
    const target = objectivePoint(mission, plane) || { x: plane.x, y: plane.y + 500, alt: plane.alt };
    const controls = autopilotControls(plane, target, 56);
    const events = stepPlane(plane, controls, STEP, groundEnvAt(plane.x, plane.y));
    updateMission(mission, plane, STEP, events, false);
    const ring = mission.rings[mission.nextRing];
    if (ring && mission.nextRing >= 2) {
      const dist = Math.hypot(ring.x - plane.x, ring.y - plane.y, ring.alt - plane.alt);
      const headingErr = Math.abs(wrapAngle(Math.atan2(ring.x - plane.x, ring.y - plane.y) - plane.heading));
      if (dist > 95 && dist < 300) {
        // Score the frame the camera would actually show: ring centre near
        // the sweet spot above the nose, at a readable range, banked.
        const cam = cameraFor(plane, VIEW_CHASE);
        const p = project(cam, ring.x, ring.y, ring.alt);
        const screenErr = p ? Math.hypot(p.x - 640, p.y - 322) : 999;
        const score = screenErr * 2.2 + Math.abs(dist - 150) * 0.5 + headingErr * 120 + (Math.abs(plane.roll) > 0.1 ? 0 : 26);
        if (score < bestScore) {
          bestScore = score;
          best = {
            plane: { ...plane },
            mission: { ...mission, rings: mission.rings.map((r) => ({ ...r })), crate: { ...mission.crate }, approach: { ...mission.approach } },
          };
        }
      }
      if (best && (dist < 88 || mission.nextRing > 2)) break;
    }
  }
  if (best) {
    Object.assign(plane, best.plane);
    Object.assign(mission, best.mission);
  }
  return {
    screen: SCREEN_PLAY,
    view: name === 'cockpit' ? VIEW_COCKPIT : VIEW_CHASE,
    time: 5.6,
    selected: 0,
  };
}
