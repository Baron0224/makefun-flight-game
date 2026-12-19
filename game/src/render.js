// Drawing the world: a dusk valley seen from a chase camera (or, with the C
// key, from the cockpit). Ground, runway, rings and clouds are projected
// from the same world functions the flight model reads, so what you see is
// exactly what you fly over. The instrument panel lives in hud.js.

import { FIELD, PALETTE } from './config.js';
import { CARGO_TARGET, RUNWAY, fieldTint, groundHeightAt, riverWetness } from './world.js';
import { valueNoise } from './random.js';

export const VIEW_CHASE = 'chase';
export const VIEW_COCKPIT = 'cockpit';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;

function parseColor(color) {
  if (color.startsWith('#')) {
    const n = parseInt(color.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const parts = color.match(/\d+/g).map(Number);
  return [parts[0], parts[1], parts[2]];
}

function mixColor(colorA, colorB, t) {
  const a = parseColor(colorA);
  const b = parseColor(colorB);
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r},${g},${bl})`;
}

const FIELD_COLORS = [PALETTE.fieldA, PALETTE.fieldB, PALETTE.fieldC, PALETTE.fieldD];

/** Camera basis for this frame: position plus forward/right/up unit vectors. */
export function cameraFor(plane, view) {
  const chase = view === VIEW_CHASE;
  // The chase camera rides a touch nose-down, the way a chase plane flies
  // above and behind: the ground ahead — runway, rings, drop zone — stays
  // in frame instead of sliding under the panel on every descent.
  const camPitch = plane.pitch * (chase ? 0.5 : 0.92) - (chase ? 0.1 : 0);
  const camRoll = plane.roll * (chase ? 0.32 : 0.85);
  const back = chase ? 27 : 0;
  const lift = chase ? 7.5 : 1.1;
  const fx = Math.sin(plane.heading) * Math.cos(camPitch);
  const fy = Math.cos(plane.heading) * Math.cos(camPitch);
  const fz = Math.sin(camPitch);
  const rx = Math.cos(plane.heading);
  const ry = -Math.sin(plane.heading);
  // Up = right x forward, then rolled around the forward axis.
  let ux = ry * fz;
  let uy = -rx * fz;
  let uz = rx * fy - ry * fx;
  const cosR = Math.cos(camRoll);
  const sinR = Math.sin(camRoll);
  const rrx = rx * cosR + ux * sinR;
  const rry = ry * cosR + uy * sinR;
  const rrz = uz * sinR;
  ux = ux * cosR - rx * sinR;
  uy = uy * cosR - ry * sinR;
  uz = uz * cosR;
  return {
    x: plane.x - fx * back,
    y: plane.y - fy * back,
    z: plane.alt - fz * back + lift,
    fx, fy, fz,
    rx: rrx, ry: rry, rz: rrz,
    ux, uy, uz,
    camRoll,
    camPitch,
    focal: (FIELD.height / 2) / Math.tan(0.54),
  };
}

/** Project a world point; null when it is behind the camera. */
export function project(cam, x, y, z) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  const depth = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  if (depth < 2) return null;
  const right = dx * cam.rx + dy * cam.ry + dz * cam.rz;
  const up = dx * cam.ux + dy * cam.uy + dz * cam.uz;
  return {
    x: FIELD.width / 2 + (right / depth) * cam.focal,
    y: FIELD.height / 2 - (up / depth) * cam.focal,
    depth,
    scale: cam.focal / depth,
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const viewBox = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    viewBox.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    viewBox.x = (canvas.width - FIELD.width * viewBox.scale) / 2;
    viewBox.y = (canvas.height - FIELD.height * viewBox.scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  function drawSky(cam, time) {
    const horizonY = FIELD.height / 2 + Math.tan(cam.camPitch) * cam.focal * 0.9;
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.42, PALETTE.skyMid);
    grad.addColorStop(0.62, PALETTE.skyLow);
    grad.addColorStop(0.72, PALETTE.fog);
    grad.addColorStop(1, PALETTE.mountainNear);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // The low sun, fixed in the west; it slides across the sky as you turn.
    const sunHeading = -Math.PI / 2;
    let rel = sunHeading - Math.atan2(cam.fx, cam.fy);
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) < 1.2) {
      const sx = FIELD.width / 2 + Math.tan(rel) * cam.focal;
      const sy = horizonY - 46;
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 260);
      glow.addColorStop(0, 'rgba(255,214,140,0.95)');
      glow.addColorStop(0.18, 'rgba(255,160,80,0.55)');
      glow.addColorStop(1, 'rgba(255,140,70,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 260, sy - 260, 520, 520);
      ctx.fillStyle = '#ffe6b0';
      ctx.beginPath();
      ctx.arc(sx, sy, 21, 0, Math.PI * 2);
      ctx.fill();
    }
    drawMountains(cam, horizonY, 0.35, PALETTE.mountainFar, 130, 11);
    drawMountains(cam, horizonY, 0.6, PALETTE.mountainNear, 84, 23);
    return horizonY;
  }

  function drawMountains(cam, horizonY, parallax, color, height, seed) {
    const heading = Math.atan2(cam.fx, cam.fy);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 30);
    for (let sx = 0; sx <= FIELD.width; sx += 16) {
      const angle = heading + ((sx - FIELD.width / 2) / cam.focal) * parallax;
      const ridge = valueNoise(angle * 3.1, seed, 1, seed) * 0.65 + valueNoise(angle * 9.7, seed + 4, 1, seed) * 0.35;
      ctx.lineTo(sx, horizonY - ridge * height + 14);
    }
    ctx.lineTo(FIELD.width, horizonY + 30);
    ctx.closePath();
    ctx.fill();
  }

  function groundColor(x, y, depth) {
    const wet = riverWetness(x, y);
    let color = wet > 0.45 ? PALETTE.river : FIELD_COLORS[fieldTint(x, y)];
    const h = groundHeightAt(x, y);
    if (wet <= 0.45 && h > 22) color = mixColor(color, PALETTE.hillShade, clamp((h - 22) / 30, 0, 0.7));
    // A whisper of per-parcel variation so big fields do not read as flat card.
    const grain = valueNoise(x, y, 90, 77);
    color = mixColor(color, grain > 0.5 ? '#ffffff' : '#201408', Math.abs(grain - 0.5) * 0.16);
    const fogT = clamp((depth - 600) / 3400, 0, 0.86);
    return mixColor(color, PALETTE.fog, fogT);
  }

  function drawGround(cam) {
    const heading = Math.atan2(cam.fx, cam.fy);
    const bands = [7, 14, 26, 48, 80, 125, 185, 265, 380, 540, 760, 1050, 1450, 1950, 2600, 3450, 4600, 6000];
    const segs = 34;
    const halfFov = 0.78;
    let prevRow = null;
    for (let b = 0; b < bands.length; b += 1) {
      const dist = bands[b];
      const row = [];
      for (let s = 0; s <= segs; s += 1) {
        const angle = heading - halfFov + (s / segs) * halfFov * 2;
        const wx = cam.x + Math.sin(angle) * dist;
        const wy = cam.y + Math.cos(angle) * dist;
        row.push({ p: project(cam, wx, wy, groundHeightAt(wx, wy)), wx, wy });
      }
      if (prevRow) {
        for (let s = 0; s < segs; s += 1) {
          const a = prevRow[s];
          const c = prevRow[s + 1];
          const d = row[s + 1];
          const e = row[s];
          if (!a.p || !c.p || !d.p || !e.p) continue;
          ctx.fillStyle = groundColor((a.wx + d.wx) / 2, (a.wy + d.wy) / 2, dist);
          ctx.beginPath();
          ctx.moveTo(a.p.x, a.p.y);
          ctx.lineTo(c.p.x, c.p.y);
          ctx.lineTo(d.p.x, d.p.y);
          ctx.lineTo(e.p.x, e.p.y);
          ctx.closePath();
          ctx.fill();
        }
      }
      prevRow = row;
    }
  }

  /** World point in camera space: right, up, depth (depth < 0 is behind). */
  function toCamSpace(cam, x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    return {
      r: dx * cam.rx + dy * cam.ry + dz * cam.rz,
      u: dx * cam.ux + dy * cam.uy + dz * cam.uz,
      d: dx * cam.fx + dy * cam.fy + dz * cam.fz,
    };
  }

  /**
   * Fill a world polygon, clipped against the camera's near plane so a quad
   * straddling the camera (the runway under a parked plane) still draws its
   * visible part instead of vanishing whole.
   */
  function quad(cam, pts, fill) {
    const NEAR = 3;
    let poly = pts.map((pt) => toCamSpace(cam, pt[0], pt[1], pt[2]));
    const clipped = [];
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const aIn = a.d >= NEAR;
      const bIn = b.d >= NEAR;
      if (aIn) clipped.push(a);
      if (aIn !== bIn) {
        const t = (NEAR - a.d) / (b.d - a.d);
        clipped.push({ r: a.r + (b.r - a.r) * t, u: a.u + (b.u - a.u) * t, d: NEAR });
      }
    }
    poly = clipped;
    if (poly.length < 3) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    poly.forEach((p, i) => {
      const sx = FIELD.width / 2 + (p.r / p.d) * cam.focal;
      const sy = FIELD.height / 2 - (p.u / p.d) * cam.focal;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fill();
  }

  function drawRunway(cam, time) {
    const hw = RUNWAY.halfWidth;
    const hl = RUNWAY.halfLength;
    quad(cam, [[-hw, -hl, 0.2], [hw, -hl, 0.2], [hw, hl, 0.2], [-hw, hl, 0.2]], PALETTE.runway);
    // Threshold bars and centreline dashes.
    for (let i = 0; i < 6; i += 1) {
      const x = -hw + 4 + i * ((hw * 2 - 8) / 5);
      quad(cam, [[x - 1.6, -hl + 6, 0.3], [x + 1.6, -hl + 6, 0.3], [x + 1.6, -hl + 30, 0.3], [x - 1.6, -hl + 30, 0.3]], PALETTE.runwayMark);
      quad(cam, [[x - 1.6, hl - 30, 0.3], [x + 1.6, hl - 30, 0.3], [x + 1.6, hl - 6, 0.3], [x - 1.6, hl - 6, 0.3]], PALETTE.runwayMark);
    }
    for (let y = -hl + 60; y < hl - 40; y += 46) {
      quad(cam, [[-1.4, y, 0.3], [1.4, y, 0.3], [1.4, y + 22, 0.3], [-1.4, y + 22, 0.3]], PALETTE.runwayMark);
    }
    // Edge lights and approach strobes, lit for the dusk.
    ctx.fillStyle = PALETTE.edgeLight;
    for (let y = -hl; y <= hl; y += 58) {
      for (const sx of [-hw - 3, hw + 3]) {
        const p = project(cam, sx, y, 0.6);
        if (!p) continue;
        const r = clamp(1.5 * p.scale * 0.06, 1, 5);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const strobe = Math.floor(time * 2) % 5;
    for (let i = 0; i < 5; i += 1) {
      const p = project(cam, 0, -hl - 30 - i * 34, 0.5);
      if (!p) continue;
      ctx.fillStyle = i === strobe ? '#ffffff' : 'rgba(255,240,200,0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(2 * p.scale * 0.06, 1, 6), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTargetZone(cam, time) {
    const { x, y, radius } = CARGO_TARGET;
    const gz = groundHeightAt(x, y);
    const pulse = 0.75 + Math.sin(time * 3) * 0.25;
    // Light pillars at the corners so the zone reads from a kilometre out.
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = x + Math.cos(a) * radius;
      const py = y + Math.sin(a) * radius;
      const base = project(cam, px, py, gz);
      const top = project(cam, px, py, gz + 120);
      if (!base || !top) continue;
      ctx.strokeStyle = `rgba(255,207,77,${0.55 * pulse})`;
      ctx.lineWidth = clamp(3 * base.scale * 0.06, 1.5, 7);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      ctx.fillStyle = PALETTE.targetZone;
      ctx.beginPath();
      ctx.arc(top.x, top.y, clamp(2 * top.scale * 0.06, 1.5, 6), 0, Math.PI * 2);
      ctx.fill();
    }
    // A translucent disc inside the outer ring, so the zone reads as one
    // lit landing pad at distance instead of three thin circles.
    ctx.fillStyle = `rgba(255,207,77,${0.13 * pulse})`;
    ctx.beginPath();
    let discStarted = false;
    for (let i = 0; i <= 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      const p = project(cam, x + Math.cos(a) * radius, y + Math.sin(a) * radius, gz + 0.4);
      if (!p) continue;
      if (!discStarted) {
        ctx.moveTo(p.x, p.y);
        discStarted = true;
      } else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    // Centre cross: the exact mark the accuracy score is measured from.
    const centreMark = project(cam, x, y, gz + 0.6);
    if (centreMark) {
      const arm = clamp(radius * 0.16 * centreMark.scale * 0.06, 5, 30);
      ctx.strokeStyle = `rgba(255,243,196,${0.9 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(centreMark.x - arm, centreMark.y);
      ctx.lineTo(centreMark.x + arm, centreMark.y);
      ctx.moveTo(centreMark.x, centreMark.y - arm * 0.5);
      ctx.lineTo(centreMark.x, centreMark.y + arm * 0.5);
      ctx.stroke();
    }
    for (const [r, alpha] of [[radius, 0.75], [radius * 0.62, 0.85], [radius * 0.3, 0.95]]) {
      ctx.strokeStyle = `rgba(255,207,77,${alpha * pulse})`;
      ctx.lineWidth = 6;
      ctx.shadowColor = PALETTE.targetZone;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 36; i += 1) {
        const a = (i / 36) * Math.PI * 2;
        const p = project(cam, x + Math.cos(a) * r, y + Math.sin(a) * r, gz + 0.4);
        if (!p) continue;
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    const beacon = project(cam, x, y, gz + 60 + Math.sin(time * 2.2) * 6);
    if (beacon) {
      ctx.fillStyle = PALETTE.targetZone;
      ctx.beginPath();
      ctx.arc(beacon.x, beacon.y, clamp(3 * beacon.scale * 0.06, 2, 8), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRing(cam, ring, isNext, time) {
    const pulse = isNext ? 0.8 + Math.sin(time * 4) * 0.2 : 0.55;
    const rx = Math.cos(ring.heading);
    const ry = -Math.sin(ring.heading);
    ctx.strokeStyle = isNext ? PALETTE.ringNext : PALETTE.ringIdle;
    ctx.globalAlpha = pulse;
    const rim = [];
    for (let i = 0; i <= 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      const wx = ring.x + rx * Math.cos(a) * ring.radius;
      const wy = ring.y + ry * Math.cos(a) * ring.radius;
      const wz = ring.alt + Math.sin(a) * ring.radius;
      rim.push(project(cam, wx, wy, wz));
    }
    const centre = project(cam, ring.x, ring.y, ring.alt);
    if (!centre) {
      ctx.globalAlpha = 1;
      return;
    }
    ctx.lineWidth = clamp(ring.radius * centre.scale * 0.09, 2, 16);
    ctx.shadowColor = isNext ? PALETTE.ringNext : PALETTE.ringIdle;
    ctx.shadowBlur = isNext ? 18 : 6;
    ctx.beginPath();
    let started = false;
    for (const p of rim) {
      if (!p) continue;
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (isNext) {
      // A breathing outer halo, so the gate to fly through next is the one
      // hoop on screen that cannot be mistaken for scenery.
      const haloR = ring.radius * (1.14 + Math.sin(time * 4) * 0.04);
      ctx.strokeStyle = 'rgba(255,243,196,0.4)';
      ctx.lineWidth = clamp(ring.radius * centre.scale * 0.03, 1.5, 6);
      ctx.beginPath();
      let haloStarted = false;
      for (let i = 0; i <= 28; i += 1) {
        const a = (i / 28) * Math.PI * 2;
        const p = project(cam, ring.x + rx * Math.cos(a) * haloR, ring.y + ry * Math.cos(a) * haloR, ring.alt + Math.sin(a) * haloR);
        if (!p) continue;
        if (!haloStarted) {
          ctx.moveTo(p.x, p.y);
          haloStarted = true;
        } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    if (isNext) {
      // Direction chevrons on the hoop so the line through it reads at speed.
      ctx.strokeStyle = 'rgba(255,243,196,0.85)';
      ctx.lineWidth = clamp(ring.radius * centre.scale * 0.045, 1.5, 7);
      for (const side of [-1, 1]) {
        const tip = project(cam, ring.x + rx * side * ring.radius * 0.72, ring.y + ry * side * ring.radius * 0.72, ring.alt);
        if (!tip) continue;
        ctx.beginPath();
        ctx.moveTo(tip.x - side * 9, tip.y - 9);
        ctx.lineTo(tip.x + side * 5, tip.y);
        ctx.lineTo(tip.x - side * 9, tip.y + 9);
        ctx.stroke();
      }
    }
    // Four bright studs so the hoop reads as built, not drawn.
    ctx.fillStyle = '#fff3c4';
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const p = project(cam, ring.x + rx * Math.cos(a) * ring.radius, ring.y + ry * Math.cos(a) * ring.radius, ring.alt + Math.sin(a) * ring.radius);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(1.6 * p.scale * 0.06, 1.5, 6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawClouds(cam, clouds) {
    const sorted = clouds
      .map((c) => ({ c, p: project(cam, c.x, c.y, c.alt) }))
      .filter((e) => e.p && e.p.depth < 7000)
      .sort((a, b) => b.p.depth - a.p.depth);
    for (const { c, p } of sorted) {
      const w = c.size * p.scale * 0.5;
      if (w < 8) continue;
      const alpha = clamp(1.6 - p.depth / 4500, 0.12, 0.5);
      // Puffy dusk cloud: lit tops, shaded bellies, several overlapping lobes.
      const lobes = [[0, 0, 1], [-0.52, 0.14, 0.64], [0.54, 0.12, 0.7], [-0.2, -0.2, 0.62], [0.24, -0.18, 0.58], [0, 0.2, 0.8]];
      ctx.fillStyle = c.shade > 0.5 ? `rgba(198,120,130,${alpha})` : `rgba(176,110,128,${alpha})`;
      for (const [ox, oy, s] of lobes) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.3 + w * 0.05, w * 0.5 * s, w * 0.17 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(255,205,160,${alpha * 0.95})`;
      for (const [ox, oy, s] of lobes) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.3 - w * 0.045, w * 0.46 * s, w * 0.13 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawShadow(cam, plane) {
    const gz = groundHeightAt(plane.x, plane.y);
    const p = project(cam, plane.x, plane.y, gz + 0.3);
    if (!p) return;
    const height = Math.max(0, plane.alt - gz);
    const spread = clamp(30 * p.scale * 0.06, 4, 110) * (1 + height / 200);
    const alpha = clamp(0.5 - height / 750, 0.06, 0.5);
    ctx.fillStyle = `rgba(20,12,20,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, spread, spread * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /** The courier herself, drawn from behind and above: wings, tail, prop blur. */
  function drawAircraft(plane, time, big) {
    const cx = FIELD.width / 2;
    const cy = (big ? FIELD.height * 0.52 : FIELD.height * 0.585) - plane.pitch * 46 + Math.sin(time * 2.1) * 1.6;
    const bank = plane.roll * 0.68;
    const span = big ? 430 : 318;
    const k = span / 318;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(bank);
    const squash = 1 - Math.abs(plane.pitch) * 0.22;
    ctx.scale(k, k * squash);
    // Wings: broad chord, slight dihedral, shaded underside, accent tips.
    ctx.fillStyle = PALETTE.planeBody;
    ctx.beginPath();
    ctx.moveTo(-159, 2);
    ctx.lineTo(-34, -12);
    ctx.lineTo(34, -12);
    ctx.lineTo(159, 2);
    ctx.lineTo(150, 22);
    ctx.lineTo(28, 14);
    ctx.lineTo(-28, 14);
    ctx.lineTo(-150, 22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(120,90,70,0.35)';
    ctx.beginPath();
    ctx.moveTo(-150, 22);
    ctx.lineTo(150, 22);
    ctx.lineTo(140, 14);
    ctx.lineTo(-140, 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,60,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-96, -4);
    ctx.lineTo(-92, 16);
    ctx.moveTo(96, -4);
    ctx.lineTo(92, 16);
    ctx.stroke();
    ctx.fillStyle = PALETTE.planeAccent;
    ctx.fillRect(-159, 0, 30, 17);
    ctx.fillRect(129, 0, 30, 17);
    // Fuselage: deep body tapering to the tail, accent spine stripe.
    ctx.fillStyle = PALETTE.planeBody;
    ctx.beginPath();
    ctx.moveTo(-21, -42);
    ctx.quadraticCurveTo(0, -50, 21, -42);
    ctx.lineTo(14, 40);
    ctx.lineTo(-14, 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeAccent;
    ctx.fillRect(-21, -44, 42, 10);
    ctx.fillRect(-3.5, -34, 7, 66);
    // Canopy bubble with a dusk highlight and a pilot silhouette.
    ctx.fillStyle = PALETTE.canopy;
    ctx.beginPath();
    ctx.ellipse(0, -14, 13, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(40,34,52,0.55)';
    ctx.beginPath();
    ctx.arc(0, -12, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,220,170,0.8)';
    ctx.beginPath();
    ctx.ellipse(-4.5, -21, 4.5, 9, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Tailplane and fin with accent rudder.
    ctx.fillStyle = PALETTE.planeBody;
    ctx.beginPath();
    ctx.moveTo(-58, 38);
    ctx.lineTo(58, 38);
    ctx.lineTo(48, 50);
    ctx.lineTo(-48, 50);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeAccent;
    ctx.beginPath();
    ctx.moveTo(-5, 32);
    ctx.lineTo(5, 32);
    ctx.lineTo(5, 54);
    ctx.lineTo(-5, 54);
    ctx.closePath();
    ctx.fill();
    // Prop blur disc at the nose, spinning faster with throttle.
    const blur = 0.12 + plane.throttle * 0.2;
    ctx.fillStyle = `rgba(240,230,210,${blur})`;
    ctx.beginPath();
    ctx.ellipse(0, -47, 52, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(60,50,60,${0.3 + plane.throttle * 0.35})`;
    ctx.lineWidth = 3.5;
    const bladeAngle = time * (6 + plane.throttle * 40);
    ctx.beginPath();
    ctx.moveTo(Math.cos(bladeAngle) * -50, -47 + Math.sin(bladeAngle) * 3.5);
    ctx.lineTo(Math.cos(bladeAngle) * 50, -47 - Math.sin(bladeAngle) * 3.5);
    ctx.stroke();
    ctx.fillStyle = PALETTE.planeDark;
    ctx.beginPath();
    ctx.arc(0, -47, 5, 0, Math.PI * 2);
    ctx.fill();
    // Wingtip lights: red left, green right, blinking strobe on the tail.
    ctx.fillStyle = '#ff4a3e';
    ctx.shadowColor = '#ff4a3e';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(-155, 10, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3eff7a';
    ctx.shadowColor = '#3eff7a';
    ctx.beginPath();
    ctx.arc(155, 10, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (Math.floor(time * 1.4) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(0, 52, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Cockpit framing for the first-person variant: nose, coaming, pillars. */
  function drawCockpitFrame(plane) {
    ctx.fillStyle = PALETTE.planeDark;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.height);
    ctx.lineTo(0, FIELD.height * 0.78);
    ctx.lineTo(FIELD.width * 0.3, FIELD.height * 0.72);
    ctx.lineTo(FIELD.width * 0.5, FIELD.height * 0.685);
    ctx.lineTo(FIELD.width * 0.7, FIELD.height * 0.72);
    ctx.lineTo(FIELD.width, FIELD.height * 0.78);
    ctx.lineTo(FIELD.width, FIELD.height);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeBody;
    ctx.beginPath();
    ctx.moveTo(FIELD.width * 0.44, FIELD.height * 0.72);
    ctx.lineTo(FIELD.width * 0.5, FIELD.height * 0.665);
    ctx.lineTo(FIELD.width * 0.56, FIELD.height * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeAccent;
    ctx.fillRect(FIELD.width * 0.488, FIELD.height * 0.665, FIELD.width * 0.024, 8);
    ctx.strokeStyle = 'rgba(20,16,28,0.88)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(-10, FIELD.height * 0.14);
    ctx.lineTo(FIELD.width * 0.13, FIELD.height * 0.74);
    ctx.moveTo(FIELD.width + 10, FIELD.height * 0.14);
    ctx.lineTo(FIELD.width * 0.87, FIELD.height * 0.74);
    ctx.stroke();
    // Gunsight-style centre post the eye can rest on.
    ctx.strokeStyle = 'rgba(255,233,176,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(FIELD.width / 2, FIELD.height * 0.47, 26, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawCrate(cam, crate) {
    if (crate.state === 'carried') return;
    const p = project(cam, crate.x, crate.y, crate.alt + 1.2);
    if (!p) return;
    const s = clamp(7.5 * p.scale * 0.06, 6, 60);
    ctx.fillStyle = PALETTE.crate;
    ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    ctx.strokeStyle = '#7a5226';
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
    ctx.beginPath();
    ctx.moveTo(p.x - s / 2, p.y - s / 2);
    ctx.lineTo(p.x + s / 2, p.y + s / 2);
    ctx.moveTo(p.x + s / 2, p.y - s / 2);
    ctx.lineTo(p.x - s / 2, p.y + s / 2);
    ctx.stroke();
    if (crate.state === 'falling') {
      // Dotted arc of where the crate is headed, so the drop reads in flight.
      ctx.fillStyle = 'rgba(255,233,176,0.65)';
      let px = crate.x;
      let py = crate.y;
      let pz = crate.alt;
      let pvx = crate.vx;
      let pvy = crate.vy;
      let pvz = crate.vz;
      for (let i = 0; i < 22; i += 1) {
        const dt = 0.14;
        pvz = Math.max(pvz - 9.81 * dt, crate.age + i * dt > 0.8 ? -7.5 : -40);
        pvx -= pvx * 0.3 * dt;
        pvy -= pvy * 0.3 * dt;
        px += pvx * dt;
        py += pvy * dt;
        pz += pvz * dt;
        if (pz < groundHeightAt(px, py)) break;
        const dp = project(cam, px, py, pz);
        if (!dp) continue;
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, clamp(1.4 * dp.scale * 0.06, 1.2, 4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (crate.state === 'falling' && crate.age > 0.8) {
      ctx.strokeStyle = 'rgba(255,240,200,0.8)';
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.4, p.y - s / 2);
      ctx.lineTo(p.x - s * 0.9, p.y - s * 1.7);
      ctx.moveTo(p.x + s * 0.4, p.y - s / 2);
      ctx.lineTo(p.x + s * 0.9, p.y - s * 1.7);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,170,0.85)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - s * 1.8, s * 1.1, s * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawDropTrajectory(cam, marker, plane) {
    if (!marker) return;
    const gz = groundHeightAt(marker.x, marker.y);
    const p = project(cam, marker.x, marker.y, gz + 0.5);
    if (!p) return;
    const r = clamp(9 * p.scale * 0.06, 4, 42);
    ctx.strokeStyle = PALETTE.inkCyan;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - r * 1.4, p.y);
    ctx.lineTo(p.x + r * 1.4, p.y);
    ctx.moveTo(p.x, p.y - r * 1.4);
    ctx.lineTo(p.x, p.y + r * 1.4);
    ctx.stroke();
  }

  /** Dust and spark puffs (touchdown smoke, ring-pass flashes). */
  function drawParticles(cam, particles) {
    if (!particles) return;
    for (const pt of particles) {
      const p = project(cam, pt.x, pt.y, pt.z);
      if (!p) continue;
      const r = clamp(pt.size * p.scale * 0.06, 1.5, 60);
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = clamp(pt.life, 0, 1) * 0.75;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Paint the world for one frame. HUD and screens are drawn by the caller. */
  function drawWorld(state) {
    const { plane, mission, clouds, view, time, dropMarkerPoint, particles, bigPlane } = state;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(viewBox.scale, 0, 0, viewBox.scale, viewBox.x, viewBox.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, FIELD.width, FIELD.height);
    ctx.clip();
    if (plane.stalled) {
      const shake = Math.sin(time * 47) * 3;
      ctx.translate(shake, Math.cos(time * 39) * 2);
    }
    const cam = cameraFor(plane, view);
    drawSky(cam, time);
    drawGround(cam);
    drawRunway(cam, time);
    if (mission.kind === 'cargo') drawTargetZone(cam, time);
    drawShadow(cam, plane);
    if (mission.kind === 'ring') {
      mission.rings.forEach((ring, i) => {
        if (!ring.passed) drawRing(cam, ring, i === mission.nextRing, time);
      });
    }
    drawDropTrajectory(cam, dropMarkerPoint, plane);
    drawCrate(cam, mission.crate);
    drawParticles(cam, particles);
    drawClouds(cam, clouds);
    if (view === VIEW_CHASE) drawAircraft(plane, time, bigPlane);
    else drawCockpitFrame(plane);
    ctx.restore();
    return cam;
  }

  return { drawWorld, ctx };
}
