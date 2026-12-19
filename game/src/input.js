// Keyboard and mouse input. Held keys and pointer position give continuous
// stick and throttle demands; one-shot presses (drop, pause, restart, mission
// picks) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice.

export const ACTION_DROP = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_CONFIRM = 8;
export const ACTION_VIEW = 16;
export const ACTION_PICK_1 = 32;
export const ACTION_PICK_2 = 64;
export const ACTION_PICK_3 = 128;

const PITCH_UP = new Set(['ArrowUp']);
const PITCH_DOWN = new Set(['ArrowDown']);
const ROLL_LEFT = new Set(['ArrowLeft', 'KeyA']);
const ROLL_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THROTTLE_UP = new Set(['KeyW', 'ShiftLeft', 'ShiftRight']);
const THROTTLE_DOWN = new Set(['KeyS', 'ControlLeft', 'ControlRight']);
const BRAKE = new Set(['KeyB']);

export function createInput(canvas) {
  const held = { pitchUp: false, pitchDown: false, rollLeft: false, rollRight: false, throttleUp: false, throttleDown: false, brake: false };
  let actions = 0;
  let pointerX = 0.5;
  let pointerY = 0.5;
  let pointerActive = false;
  let pointerMovedAt = -10;

  function setHeld(code, down) {
    if (PITCH_UP.has(code)) held.pitchUp = down;
    else if (PITCH_DOWN.has(code)) held.pitchDown = down;
    else if (ROLL_LEFT.has(code)) held.rollLeft = down;
    else if (ROLL_RIGHT.has(code)) held.rollRight = down;
    else if (THROTTLE_UP.has(code)) held.throttleUp = down;
    else if (THROTTLE_DOWN.has(code)) held.throttleDown = down;
    else if (BRAKE.has(code)) held.brake = down;
    else return false;
    return true;
  }

  window.addEventListener('keydown', (event) => {
    if (setHeld(event.code, true)) {
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Space') actions |= ACTION_DROP | ACTION_CONFIRM;
    else if (event.code === 'Enter') actions |= ACTION_CONFIRM;
    else if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    else if (event.code === 'KeyR') actions |= ACTION_RESTART;
    else if (event.code === 'KeyC') actions |= ACTION_VIEW;
    else if (event.code === 'Digit1') actions |= ACTION_PICK_1;
    else if (event.code === 'Digit2') actions |= ACTION_PICK_2;
    else if (event.code === 'Digit3') actions |= ACTION_PICK_3;
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    setHeld(event.code, false);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything.
  window.addEventListener('blur', () => {
    for (const key of Object.keys(held)) held[key] = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    pointerX = (event.clientX - rect.left) / rect.width;
    pointerY = (event.clientY - rect.top) / rect.height;
    pointerActive = true;
    pointerMovedAt = performance.now() / 1000;
  });
  canvas.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /**
     * This frame's continuous demands: pitch/roll in -1..1, throttleDelta in
     * units per second. The mouse adds fine control around the centre of the
     * screen and fades out a few seconds after it last moved, so keyboard
     * pilots are never fought by a parked pointer.
     */
    readControls() {
      let pitchIn = (held.pitchUp ? 1 : 0) - (held.pitchDown ? 1 : 0);
      let rollIn = (held.rollRight ? 1 : 0) - (held.rollLeft ? 1 : 0);
      if (pointerActive && performance.now() / 1000 - pointerMovedAt < 4) {
        const mx = (pointerX - 0.5) * 2;
        const my = (0.5 - pointerY) * 2;
        if (Math.abs(mx) > 0.08) rollIn += mx * 0.55;
        if (Math.abs(my) > 0.08) pitchIn += my * 0.45;
      }
      pitchIn = Math.max(-1, Math.min(1, pitchIn));
      rollIn = Math.max(-1, Math.min(1, rollIn));
      const throttleDelta = (held.throttleUp ? 0.55 : 0) - (held.throttleDown ? 0.7 : 0);
      return { pitchIn, rollIn, throttleDelta, brake: held.brake };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
