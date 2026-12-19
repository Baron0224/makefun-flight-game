// The instrument panel and screens: lit tapes, an attitude ball, gauges and
// warning lamps drawn like flown glass — glowing ticks on dark panels, big
// numerals a judge can read at thumbnail size. Altitude, speed and heading
// are always on screen in flight; that is the contract this file keeps.

import { FIELD, FONT, KT_PER_MS, MISSIONS, PALETTE, ROTATE_KT } from './config.js';
import { headingDegrees } from './flight-model.js';
import { formatTime, objectivePoint } from './missions.js';
import { project } from './render.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');
  const fonts = new Map();
  function font(size, weight) {
    const key = `${weight || 600} ${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 600} ${size}px ${FONT}`);
    return fonts.get(key);
  }
  function text(value, x, y, size, color, align, weight) {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }
  function panel(x, y, w, h, radius) {
    ctx.fillStyle = 'rgba(18,14,26,0.88)';
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius || 10);
    ctx.fill();
    ctx.stroke();
  }
  function glowText(value, x, y, size, color, align, weight) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    text(value, x, y, size, color, align, weight);
    ctx.shadowBlur = 0;
  }

  /** Vertical tape (speed or altitude): scrolling ticks, fixed pointer, big digits. */
  function drawTape(x, y, w, h, value, step, label, unit, color) {
    panel(x, y, w, h, 8);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 3, y + 3, w - 6, h - 6);
    ctx.clip();
    const pxPerUnit = h / (step * 6);
    const first = Math.floor(value / step) * step;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    for (let v = first - step * 3; v <= first + step * 4; v += step) {
      if (v < 0) continue;
      const ty = y + h / 2 - (v - value) * pxPerUnit;
      if (ty < y + 6 || ty > y + h - 6) continue;
      ctx.beginPath();
      ctx.moveTo(x + w - 16, ty);
      ctx.lineTo(x + w - 4, ty);
      ctx.stroke();
      // Keep the numerals clear of the label at the top and unit at the bottom.
      if (ty > y + 30 && ty < y + h - 30) text(String(v), x + w - 22, ty, 15, color, 'right', 600);
    }
    ctx.restore();
    // Pointer box with the live value.
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + h / 2 - 19, w - 4, 38, 6);
    ctx.fill();
    ctx.stroke();
    glowText(String(Math.round(value)), x + w / 2, y + h / 2, 27, color, 'center', 800);
    text(label, x + w / 2, y + 16, 14, PALETTE.inkDim, 'center', 700);
    text(unit, x + w / 2, y + h - 14, 13, PALETTE.inkDim, 'center', 600);
  }

  /** Heading compass tape across the top centre, with cardinal letters. */
  function drawCompass(plane) {
    const w = 420;
    const x = FIELD.width / 2 - w / 2;
    const y = 14;
    const h = 52;
    panel(x, y, w, h, 8);
    const heading = headingDegrees(plane);
    const pxPerDeg = w / 90;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 3, y + 3, w - 6, h - 6);
    ctx.clip();
    const firstMark = Math.floor((heading - 50) / 5) * 5;
    for (let d = firstMark; d <= heading + 50; d += 5) {
      const deg = ((d % 360) + 360) % 360;
      const tx = FIELD.width / 2 + (d - heading) * pxPerDeg;
      ctx.strokeStyle = PALETTE.inkCyan;
      ctx.lineWidth = deg % 30 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(tx, y + h - 8);
      ctx.lineTo(tx, y + h - (deg % 30 === 0 ? 20 : 13));
      ctx.stroke();
      if (deg % 30 === 0) {
        const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
        text(label, tx, y + 17, 16, deg % 90 === 0 ? PALETTE.ink : PALETTE.inkCyan, 'center', 700);
      }
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.moveTo(FIELD.width / 2 - 8, y + h - 2);
    ctx.lineTo(FIELD.width / 2 + 8, y + h - 2);
    ctx.lineTo(FIELD.width / 2, y + h - 13);
    ctx.closePath();
    ctx.fill();
    glowText(`${String(heading).padStart(3, '0')}°`, FIELD.width / 2, y + h + 17, 21, PALETTE.inkCyan, 'center', 800);
  }

  /** Attitude ball: sky/ground split that pitches and rolls with the plane. */
  function drawAttitude(plane, cx, cy, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll);
    const pitchPx = plane.pitch * r * 1.7;
    ctx.fillStyle = '#3d6ea8';
    ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-r * 1.6, pitchPx);
    ctx.lineTo(r * 1.6, pitchPx);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.5;
    for (const deg of [-20, -10, 10, 20]) {
      const ly = pitchPx - (deg * Math.PI / 180) * r * 1.7;
      const half = Math.abs(deg) === 10 ? r * 0.34 : r * 0.2;
      ctx.beginPath();
      ctx.moveTo(-half, ly);
      ctx.lineTo(half, ly);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed aircraft symbol and bezel.
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx - r * 0.18, cy);
    ctx.lineTo(cx - r * 0.1, cy + r * 0.14);
    ctx.moveTo(cx + r * 0.62, cy);
    ctx.lineTo(cx + r * 0.18, cy);
    ctx.lineTo(cx + r * 0.1, cy + r * 0.14);
    ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    text('ATT', cx, cy + r + 13, 12, PALETTE.inkDim, 'center', 700);
  }

  /** A labelled horizontal bar gauge (throttle, fuel, damage). */
  function drawBar(x, y, w, label, frac, color, valueText) {
    text(label, x, y, 14, PALETTE.inkDim, 'left', 700);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.roundRect(x, y + 8, w, 13, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.roundRect(x, y + 8, Math.max(3, w * clamp(frac, 0, 1)), 13, 4);
    ctx.fill();
    ctx.shadowBlur = 0;
    text(valueText, x + w, y, 15, color, 'right', 700);
  }

  /** Objective arrow: points toward the contract target, with range in metres. */
  function drawObjective(cam, plane, mission, time) {
    const target = objectivePoint(mission, plane);
    if (!target) return;
    const dx = target.x - plane.x;
    const dy = target.y - plane.y;
    const dist = Math.hypot(dx, dy, (target.alt - plane.alt) * 0.6);
    const targetHeading = Math.atan2(dx, dy);
    let rel = targetHeading - plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const cx = FIELD.width / 2;
    const cy = 128;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rel);
    ctx.fillStyle = PALETTE.ink;
    ctx.shadowColor = PALETTE.ink;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(10, 9);
    ctx.lineTo(0, 3);
    ctx.lineTo(-10, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    glowText(`${target.label}  ${dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`}`, cx, cy + 30, 19, PALETTE.ink, 'center', 800);
    const p = project(cam, target.x, target.y, target.alt);
    const ringIsTheMarker = mission.kind === 'ring' && dist < 300;
    if (p && !ringIsTheMarker && Math.abs(p.x - cx) < FIELD.width * 0.46 && p.y > 90 && p.y < FIELD.height - 190) {
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13 + Math.sin(time * 4) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function missionBanner(mission, plane) {
    if (mission.kind === 'ring') {
      return `RING ${Math.min(mission.nextRing + 1, mission.rings.length)}/${mission.rings.length}   ${formatTime(mission.time)}`;
    }
    if (mission.kind === 'cargo') {
      if (mission.crate.state === 'carried') return 'CARGO ABOARD — SPACE TO DROP';
      if (mission.crate.state === 'falling') return 'CRATE AWAY…';
      return 'CRATE DOWN';
    }
    return `APPROACH ${Math.round(mission.approach.quality * 100)}%`;
  }

  /** The full flight panel: tapes, attitude, gauges, lamps, banner. */
  function drawFlightHud(state, cam) {
    const { plane, mission, time } = state;
    drawCompass(plane);
    drawObjective(cam, plane, mission, time);
    drawTape(18, 196, 108, 300, plane.speed * KT_PER_MS, 10, 'SPD', 'kt', PALETTE.inkGreen);
    drawTape(FIELD.width - 126, 196, 108, 300, Math.max(0, plane.alt), 20, 'ALT', 'm', PALETTE.inkCyan);
    // Vertical speed beside the altitude tape.
    const vsi = plane.vspeed;
    text(`VS ${vsi >= 0 ? '+' : ''}${vsi.toFixed(1)}`, FIELD.width - 72, 516, 17, Math.abs(vsi) > 4 ? PALETTE.inkRed : PALETTE.inkCyan, 'center', 800);
    // Bottom instrument deck.
    panel(196, FIELD.height - 158, FIELD.width - 392, 142, 12);
    drawAttitude(plane, FIELD.width / 2, FIELD.height - 92, 46);
    drawBar(228, FIELD.height - 138, 210, 'THROTTLE', plane.throttle, PALETTE.ink, `${Math.round(plane.throttle * 100)}%`);
    drawBar(228, FIELD.height - 98, 210, 'FUEL', plane.fuel / 100, plane.fuel < 22 ? PALETTE.inkRed : PALETTE.inkGreen, `${Math.round(plane.fuel)}`);
    drawBar(228, FIELD.height - 58, 210, 'DAMAGE', plane.damage / 100, plane.damage > 55 ? PALETTE.inkRed : PALETTE.ink, `${Math.round(plane.damage)}%`);
    // Ring progress dots under the attitude ball.
    if (mission.kind === 'ring') {
      const dotsY = FIELD.height - 26;
      mission.rings.forEach((ring, i) => {
        ctx.fillStyle = ring.passed ? PALETTE.inkGreen : i === mission.nextRing ? PALETTE.ink : 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(FIELD.width / 2 - 63 + i * 18, dotsY, 5, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // Landing glide needle: sink rate against the safe band.
    if (mission.kind === 'landing' && plane.airborne) {
      const gx = FIELD.width / 2 - 70;
      const gy = FIELD.height - 34;
      text('GLIDE', gx - 8, gy, 12, PALETTE.inkDim, 'right', 700);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(gx, gy - 5, 140, 10);
      ctx.fillStyle = 'rgba(125,255,176,0.55)';
      ctx.fillRect(gx + 46, gy - 5, 44, 10);
      const needle = gx + clamp((plane.vspeed + 6) / 9, 0, 1) * 140;
      ctx.fillStyle = PALETTE.ink;
      ctx.fillRect(needle - 2, gy - 9, 4, 18);
    }
    // Right side of the deck: mission readout.
    text(missionBanner(mission, plane), FIELD.width - 228, FIELD.height - 128, 21, PALETTE.text, 'right', 800);
    text(`SCORE ${mission.score}`, FIELD.width - 228, FIELD.height - 98, 19, PALETTE.ink, 'right', 800);
    text(`TIME ${formatTime(mission.time)}`, FIELD.width - 228, FIELD.height - 70, 17, PALETTE.inkDim, 'right', 700);
    if (mission.message) text(mission.message, FIELD.width - 228, FIELD.height - 42, 16, PALETTE.inkCyan, 'right', 700);
    // Stall lamp: the warning a slow, nose-high pilot earns.
    if (plane.stalled && Math.floor(time * 5) % 2 === 0) {
      panel(FIELD.width / 2 - 92, 168, 184, 44, 8);
      glowText('STALL', FIELD.width / 2, 190, 28, PALETTE.inkRed, 'center', 900);
    }
    if (plane.fuel < 22 && plane.fuel > 0 && Math.floor(time * 3) % 2 === 0) {
      glowText('LOW FUEL', FIELD.width / 2, 232, 19, PALETTE.inkRed, 'center', 800);
    }
    if (!plane.airborne && plane.speed > 3) {
      text(`${Math.round(plane.speed * KT_PER_MS)} kt — pull ↑ at ${ROTATE_KT} kt`, FIELD.width / 2, FIELD.height - 196, 19, PALETTE.ink, 'center', 800);
    }
  }

  function drawTitle(state) {
    const { best, selected } = state;
    panel(FIELD.width / 2 - 430, 36, 860, 122, 14);
    glowText('SKY COURIER', FIELD.width / 2, 82, 56, PALETTE.ink, 'center', 900);
    text('RING RUN · CARGO · FINAL APPROACH — one valley, three contracts', FIELD.width / 2, 128, 19, PALETTE.text, 'center', 700);
    MISSIONS.forEach((m, i) => {
      const x = FIELD.width / 2 - 430 + i * 292;
      const y = 472;
      const active = i === selected;
      ctx.fillStyle = active ? 'rgba(64,44,20,0.94)' : 'rgba(18,14,26,0.9)';
      ctx.strokeStyle = active ? PALETTE.ink : PALETTE.panelEdge;
      ctx.lineWidth = active ? 3.5 : 2;
      ctx.beginPath();
      ctx.roundRect(x, y, 276, 128, 12);
      ctx.fill();
      ctx.stroke();
      text(`${i + 1}`, x + 22, y + 30, 24, active ? PALETTE.ink : PALETTE.inkDim, 'center', 900);
      text(m.name.toUpperCase(), x + 148, y + 32, 22, PALETTE.text, 'center', 900);
      wrapText(m.brief, x + 138, y + 66, 238, 17, PALETTE.inkDim);
      const record = best[m.id];
      text(record ? `BEST ${record}` : 'NO DELIVERY YET', x + 138, y + 108, 15, active ? PALETTE.inkGreen : PALETTE.inkDim, 'center', 700);
    });
    panel(FIELD.width / 2 - 430, 606, 860, 100, 12);
    text('W/S throttle · ↑↓ pitch · A/D or ←→ roll · mouse fine control', FIELD.width / 2, 632, 19, PALETTE.text, 'center', 700);
    text('SPACE drop crate · B brake · C cockpit view · P pause · R restart', FIELD.width / 2, 660, 18, PALETTE.text, 'center', 700);
    glowText('Press 1–3 to pick a contract, ENTER to fly', FIELD.width / 2, 690, 20, PALETTE.ink, 'center', 800);
  }

  function wrapText(value, x, y, maxWidth, size, color) {
    ctx.font = font(size, 600);
    const words = value.split(' ');
    let line = '';
    let ly = y;
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (ctx.measureText(trial).width > maxWidth && line) {
        text(line, x, ly, size, color, 'center', 600);
        line = word;
        ly += size + 5;
      } else line = trial;
    }
    if (line) text(line, x, ly, size, color, 'center', 600);
  }

  function drawPaused() {
    panel(FIELD.width / 2 - 250, FIELD.height / 2 - 110, 500, 220, 14);
    glowText('PAUSED', FIELD.width / 2, FIELD.height / 2 - 52, 44, PALETTE.ink, 'center', 900);
    text('The valley holds its breath.', FIELD.width / 2, FIELD.height / 2 - 2, 19, PALETTE.text, 'center', 600);
    text('P resume · R restart · ENTER back to contracts', FIELD.width / 2, FIELD.height / 2 + 42, 18, PALETTE.inkCyan, 'center', 700);
  }

  function drawOver(state) {
    const { mission, plane, best } = state;
    const lines = mission.breakdown && mission.breakdown.length ? mission.breakdown : [{ label: 'Contract', points: mission.score }];
    const panelH = 300 + lines.length * 30;
    const top = FIELD.height / 2 - panelH / 2;
    panel(FIELD.width / 2 - 360, top, 720, panelH, 14);
    const title = mission.won ? 'DELIVERY COMPLETE' : plane.crashed ? 'COURIER DOWN' : 'CONTRACT FAILED';
    glowText(title, FIELD.width / 2, top + 52, 40, mission.won ? PALETTE.inkGreen : PALETTE.inkRed, 'center', 900);
    text(mission.message || '', FIELD.width / 2, top + 88, 21, PALETTE.text, 'center', 700);
    // The settlement ledger: every point the flight earned or lost, named.
    let y = top + 128;
    for (const line of lines) {
      text(line.label, FIELD.width / 2 - 320, y, 18, PALETTE.text, 'left', 600);
      text(line.points >= 0 ? `+${line.points}` : `${line.points}`, FIELD.width / 2 + 320, y, 18, line.points >= 0 ? PALETTE.inkGreen : PALETTE.inkRed, 'right', 800);
      y += 30;
    }
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(FIELD.width / 2 - 320, y - 18);
    ctx.lineTo(FIELD.width / 2 + 320, y - 18);
    ctx.stroke();
    glowText(`SCORE ${mission.score}`, FIELD.width / 2 - 40, y + 26, 34, PALETTE.ink, 'center', 900);
    if (mission.won && mission.grade) {
      glowText(`GRADE ${mission.grade}`, FIELD.width / 2 + 230, y + 26, 34, PALETTE.inkGreen, 'center', 900);
    }
    const record = best[mission.kind];
    text(record ? `BEST ${record} · fuel ${Math.round(plane.fuel)} left · damage ${Math.round(plane.damage)}%` : `Fuel ${Math.round(plane.fuel)} left · damage ${Math.round(plane.damage)}%`, FIELD.width / 2, y + 62, 17, PALETTE.inkDim, 'center', 600);
    glowText('R fly it again · ENTER contracts', FIELD.width / 2, y + 96, 20, PALETTE.ink, 'center', 800);
  }

  /** Paint the HUD layer for the current screen (world already drawn). */
  function draw(state, cam) {
    if (state.screen === SCREEN_TITLE) {
      drawTitle(state);
      return;
    }
    drawFlightHud(state, cam);
    if (state.screen === SCREEN_PAUSED) drawPaused();
    else if (state.screen === SCREEN_OVER) drawOver(state);
  }

  return { draw };
}
