// Harbor Lights Cup — every control the game listens to: keyboard, mouse
// and the on-screen touch buttons. The simulation never reads the DOM or
// the keyboard directly; it reads this one object, which the play-test
// drives with real key and touch events through the browser.

export const Input = {
  keys: new Set(), // currently held KeyboardEvent.code values
  pressed: new Set(), // codes pressed since the last frame was consumed
  moveTarget: null, // {x, y} while the pointer drags a run target
  tapPoint: null, // {x, y} of the last quick tap: pass towards it
  sprintHeld: false, // the on-screen Sprint button (touch)
  usingTouch: false,

  attach(canvas) {
    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        this.pressed.add(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.sprintHeld = false;
    });

    // Mouse and touch share the pointer events: a quick tap passes
    // towards the spot, a drag runs the controlled player there.
    let downAt = null;
    let downPos = null;
    canvas.addEventListener('pointerdown', (e) => {
      downAt = performance.now();
      downPos = canvasPoint(canvas, e);
      this.moveTarget = downPos;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (downPos) this.moveTarget = canvasPoint(canvas, e);
    });
    const finishPointer = (e) => {
      if (!downPos) return;
      const p = canvasPoint(canvas, e);
      const quick = performance.now() - downAt < 260;
      const still = Math.hypot(p.x - downPos.x, p.y - downPos.y) < 14;
      if (quick && still) this.tapPoint = p;
      this.moveTarget = null;
      downPos = null;
    };
    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', () => {
      this.moveTarget = null;
      downPos = null;
    });

    // On-screen buttons for touch play.
    bindHoldButton('btn-sprint', (held) => {
      this.sprintHeld = held;
    });
    bindTapButton('btn-pass', () => this.pressed.add('TouchPass'));
    bindTapButton('btn-shoot', () => this.pressed.add('TouchShoot'));
    bindTapButton('btn-switch', () => this.pressed.add('TouchSwitch'));
  },

  // Movement vector from keys, or towards the drag target, normalised.
  moveVector(player) {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (x === 0 && y === 0 && this.moveTarget && player) {
      const dx = this.moveTarget.x - player.x;
      const dy = this.moveTarget.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > 12) {
        x = dx / d;
        y = dy / d;
      }
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  },

  get sprinting() {
    return (
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.sprintHeld
    );
  },

  // Edge-triggered actions: true once per press, then consumed.
  takePass() {
    return this.consume('Space', 'TouchPass');
  },
  takeShoot() {
    return this.consume('KeyX', 'TouchShoot');
  },
  takeSwitch() {
    return this.consume('KeyQ', 'TouchSwitch');
  },
  takeRestart() {
    return this.consume('KeyR');
  },
  takeMute() {
    return this.consume('KeyM');
  },
  takeStart() {
    return this.consume('Enter', 'NumpadEnter');
  },
  takeTapPass() {
    if (!this.tapPoint) return null;
    const p = this.tapPoint;
    this.tapPoint = null;
    return p;
  },

  consume(...codes) {
    for (const c of codes) {
      if (this.pressed.has(c)) {
        this.pressed.delete(c);
        return true;
      }
    }
    return false;
  },

  // Called at the end of every frame so a press cannot fire twice.
  endFrame() {
    this.pressed.clear();
  },
};

const GAME_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'KeyX',
  'KeyQ',
  'KeyR',
  'KeyM',
  'ShiftLeft',
  'ShiftRight',
]);

function canvasPoint(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * canvas.width,
    y: ((e.clientY - r.top) / r.height) * canvas.height,
  };
}

function bindHoldButton(id, onHold) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    onHold(true);
  });
  const release = () => onHold(false);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('pointercancel', release);
}

function bindTapButton(id, onTap) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    onTap();
  });
}
