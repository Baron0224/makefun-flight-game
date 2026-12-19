// Sky Courier: Ring Run — every tuning number, colour and label in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no flight rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second at any display rate. */
export const STEP = 1 / 60;

/** Airframe and engine limits, in metres, seconds and radians. */
export const PLANE = {
  maxThrustAccel: 14, // m/s^2 at full throttle, before drag
  dragK: 0.0042, // quadratic drag: accel = dragK * speed^2
  gravity: 9.81,
  stallSpeed: 24, // m/s: below this the wing stops holding the nose up
  stallPitch: 0.32, // rad: stall needs low speed AND a nose this high
  maxPitch: 0.62,
  maxRoll: 1.05,
  pitchRate: 0.85, // rad/s at full authority
  rollRate: 1.7,
  cruiseSpeed: 52,
  maxSpeed: 96,
  fuelCapacity: 100,
  fuelBurnIdle: 0.16, // units/s at closed throttle
  fuelBurnFull: 0.78, // extra units/s at full throttle — one tank flies the whole ring course with a reserve to spare, if the pilot is not wasteful
  gearHeight: 1.6, // metres from ground contact to the reference point
};

/** Touchdown judgement bands: vertical speed (m/s), ground speed (m/s), bank (rad). */
export const LANDING = {
  smoothSink: 1.6,
  firmSink: 3.4,
  hardSink: 5.6,
  maxTouchdownSpeed: 58,
  maxTouchdownRoll: 0.34,
  runwayHalfWidth: 26,
};

/** The three courier contracts the title screen offers. */
export const MISSIONS = [
  { id: 'ring', name: 'Ring Run', brief: 'Thread 8 sky rings in order. Beat the clock.' },
  { id: 'cargo', name: 'Cargo Drop', brief: 'Drop the crate onto the lit target zone.' },
  { id: 'landing', name: 'Final Approach', brief: 'Bring her home: gentle, slow and centred.' },
];

export const RING_COUNT = 8;
export const RING_RADIUS = 17;

/** Knots shown on the speed tape per metre-per-second of true speed. */
export const KT_PER_MS = 1.944;
/** Rotation speed hinted on the takeoff roll, in knots. */
export const ROTATE_KT = 55;

/** Dusk palette: one warm evening over the whole valley, sky to instruments. */
export const PALETTE = {
  backdrop: '#14101d',
  skyTop: '#2b2350',
  skyMid: '#7a3b5e',
  skyLow: '#e07840',
  sunGlow: '#ffb35c',
  mountainFar: '#4a2c50',
  mountainNear: '#5d3550',
  fog: '#c96a4a',
  fieldA: '#7d8f3e',
  fieldB: '#a8893c',
  fieldC: '#5f7a3a',
  fieldD: '#b57a3e',
  hillShade: '#4e6030',
  river: '#3e7ea6',
  runway: '#3a3a42',
  runwayMark: '#f2ead8',
  edgeLight: '#ffd27a',
  ringNext: '#ffd23e',
  ringIdle: '#39c2b0',
  targetZone: '#ffcf4d',
  crate: '#c98d4b',
  planeBody: '#e8e2d4',
  planeAccent: '#d94f30',
  planeDark: '#2e2a33',
  canopy: '#7ec8e3',
  panel: '#17141f',
  panelEdge: '#3a3350',
  ink: '#ffe9b0',
  inkGreen: '#7dffb0',
  inkCyan: '#8fe3ff',
  inkRed: '#ff5a4e',
  inkDim: '#9a8fb0',
  text: '#f5efe0',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where best results are kept between visits (this browser only). */
export const BEST_KEY = 'sky-courier.best';
