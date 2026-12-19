// Sky Courier: Ring Run — boot, the one loop, and the screen state machine.
// Input is read every frame, the flight model advances in fixed 1/60 s
// steps, and the renderer paints the valley and the panel. Screens: title
// (contracts), play, paused, over. ?shot=ring|landing|cargo|title|settle|cockpit
// stages a screenshot scene instead of running the loop.

import { BEST_KEY, MISSIONS, STEP } from './config.js';
import { createPlane, placeAirborne, stepPlane, EVENT_CRASH, EVENT_FUEL_EMPTY, EVENT_SCRAPE, EVENT_STALL, EVENT_TOUCHDOWN } from './flight-model.js';
import { createMission, dropMarker, missionStart, updateMission, MEVENT_CRATE_AWAY, MEVENT_CRATE_DOWN, MEVENT_LOST, MEVENT_RING_PASSED, MEVENT_WON } from './missions.js';
import { ACTION_CONFIRM, ACTION_DROP, ACTION_PAUSE, ACTION_PICK_1, ACTION_PICK_2, ACTION_PICK_3, ACTION_RESTART, ACTION_VIEW, createInput } from './input.js';
import { createRenderer, VIEW_CHASE, VIEW_COCKPIT } from './render.js';
import { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, createHud } from './hud.js';
import { createRandom } from './random.js';
import { stageShot } from './shots.js';
import { buildClouds, groundEnvAt } from './world.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261219;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const hud = createHud(canvas);
const clouds = buildClouds(createRandom(seed));

function readBest() {
  try {
    return JSON.parse(window.localStorage.getItem(BEST_KEY) ?? '{}') || {};
  } catch {
    return {};
  }
}

function saveBest(best) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Storage can be off: bests then last this visit only.
  }
}

/** A tiny synthesized engine: two detuned oscillators through a low-pass. */
function createEngineSound() {
  let ctx = null;
  let osc = null;
  let gain = null;
  return {
    start() {
      if (ctx) return;
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
      } catch {
        ctx = null;
      }
    },
    update(throttle, airborne) {
      if (!ctx || !osc) return;
      osc.frequency.value = 52 + throttle * 88;
      gain.gain.value = airborne || throttle > 0.02 ? 0.015 + throttle * 0.05 : 0;
    },
    blip(freq) {
      if (!ctx) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.4);
    },
  };
}

function makeState() {
  return {
    plane: createPlane(),
    mission: createMission('ring'),
    screen: SCREEN_TITLE,
    view: VIEW_CHASE,
    time: 0,
    selected: 0,
    best: readBest(),
    dropMarkerPoint: null,
    particles: [],
    bigPlane: false,
  };
}

/** A short-lived puff at a world point (tyre smoke, ring flash, crash sparks). */
function spawnPuffs(state, x, y, z, color, count, size) {
  for (let i = 0; i < count; i += 1) {
    state.particles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      z: z + Math.random() * 2,
      vx: (Math.random() - 0.5) * 4,
      vy: (Math.random() - 0.5) * 4,
      vz: 1.5 + Math.random() * 2.5,
      size: size * (0.7 + Math.random() * 0.7),
      life: 1,
      color,
    });
  }
}

function stepParticles(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    pt.size += dt * 6;
    pt.life -= dt * 0.9;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }
}

function startMission(state, kind) {
  state.mission = createMission(kind);
  state.plane = createPlane();
  const start = missionStart(kind);
  if (start.airborne) placeAirborne(state.plane, start);
  else {
    state.plane.x = start.x;
    state.plane.y = start.y;
    state.plane.heading = start.heading;
  }
  state.screen = SCREEN_PLAY;
  status.textContent = `${kind} contract started.`;
}

function finishMission(state) {
  state.screen = SCREEN_OVER;
  const kind = state.mission.kind;
  if (state.mission.score > (state.best[kind] || 0)) {
    state.best[kind] = state.mission.score;
    saveBest(state.best);
  }
  status.textContent = state.mission.won ? 'Delivery complete.' : 'Contract failed.';
}

function runShot(name) {
  const state = makeState();
  const scene = stageShot(name, state.plane, state.mission);
  state.screen = scene.screen;
  state.view = scene.view;
  state.time = scene.time;
  state.selected = scene.selected;
  state.bigPlane = scene.bigPlane === true;
  state.dropMarkerPoint = dropMarker(state.mission, state.plane);
  let painted = 0;
  function paint() {
    const cam = renderer.drawWorld({ plane: state.plane, mission: state.mission, clouds, view: state.view, time: state.time, dropMarkerPoint: state.dropMarkerPoint, particles: state.particles, bigPlane: state.bigPlane });
    hud.draw(state, cam);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const state = makeState();
  const input = createInput(canvas);
  const sound = createEngineSound();
  let accumulator = 0;
  let last = performance.now();

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_VIEW && state.screen === SCREEN_PLAY) {
      state.view = state.view === VIEW_CHASE ? VIEW_COCKPIT : VIEW_CHASE;
    }
    if (state.screen === SCREEN_TITLE) {
      if (actions & ACTION_PICK_1) state.selected = 0;
      if (actions & ACTION_PICK_2) state.selected = 1;
      if (actions & ACTION_PICK_3) state.selected = 2;
      if (actions & ACTION_CONFIRM) {
        sound.start();
        startMission(state, MISSIONS[state.selected].id);
      }
      return;
    }
    if (state.screen === SCREEN_PLAY && actions & ACTION_PAUSE) {
      state.screen = SCREEN_PAUSED;
      status.textContent = 'Paused.';
      return;
    }
    if (state.screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) state.screen = SCREEN_PLAY;
      else if (actions & ACTION_RESTART) startMission(state, state.mission.kind);
      return;
    }
    if (state.screen === SCREEN_OVER) {
      if (actions & ACTION_RESTART) startMission(state, state.mission.kind);
      else if (actions & ACTION_CONFIRM) state.screen = SCREEN_TITLE;
      return;
    }
    if (state.screen === SCREEN_PLAY && actions & ACTION_RESTART) startMission(state, state.mission.kind);
  }

  function step() {
    const controls = input.readControls();
    const actions = input.takeActions();
    const dropPressed = (actions & ACTION_DROP) !== 0;
    if (actions & ACTION_VIEW) state.view = state.view === VIEW_CHASE ? VIEW_COCKPIT : VIEW_CHASE;
    const events = stepPlane(state.plane, controls, STEP, groundEnvAt(state.plane.x, state.plane.y));
    const mevents = updateMission(state.mission, state.plane, STEP, events, dropPressed);
    stepParticles(state, STEP);
    if (events & EVENT_STALL) status.textContent = 'Stall warning.';
    if (events & EVENT_FUEL_EMPTY) status.textContent = 'Fuel empty.';
    if (events & EVENT_TOUCHDOWN) {
      spawnPuffs(state, state.plane.x, state.plane.y, state.plane.alt, '#e8dcc8', 10, 5);
      sound.blip(140);
    }
    if (events & EVENT_CRASH) spawnPuffs(state, state.plane.x, state.plane.y, state.plane.alt + 2, '#ff8a5c', 22, 7);
    if (events & EVENT_SCRAPE) sound.blip(90);
    if (mevents & MEVENT_RING_PASSED) {
      const ring = state.mission.rings[state.mission.nextRing - 1];
      if (ring) spawnPuffs(state, ring.x, ring.y, ring.alt, '#ffd23e', 12, 6);
      sound.blip(880);
    }
    if (mevents & MEVENT_CRATE_AWAY) sound.blip(520);
    if (mevents & MEVENT_CRATE_DOWN) sound.blip(660);
    if (mevents & (MEVENT_WON | MEVENT_LOST)) finishMission(state);
    state.dropMarkerPoint = dropMarker(state.mission, state.plane);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (state.screen === SCREEN_PLAY) {
      while (accumulator >= STEP && state.screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
        state.time += STEP;
      }
    } else {
      accumulator = 0;
      state.time += STEP;
    }
    sound.update(state.plane.throttle, state.plane.airborne);
    const cam = renderer.drawWorld({ plane: state.plane, mission: state.mission, clouds, view: state.view, time: state.time, dropMarkerPoint: state.dropMarkerPoint, particles: state.particles, bigPlane: state.screen === SCREEN_TITLE });
    hud.draw(state, cam);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.screen === SCREEN_PLAY) state.screen = SCREEN_PAUSED;
  });

  status.textContent = 'Sky Courier. Pick a contract and press Enter to fly.';
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
