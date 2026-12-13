// input.js — keyboard, mouse and touch, unified into one intent object the
// world reads each frame. Mouse click asks for a path (click-to-move);
// touch drag is a floating joystick; a quick tap also asks for a path.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered, cleared by the world
    this.mouse = { x: 0, y: 0, down: false, seen: false };
    this.clickQueue = []; // {x, y} in canvas pixels
    this.joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
    this.tapStart = null;
    this.anyGesture = false;
    this.onGesture = null;
    this.bind();
  }

  bind() {
    const gesture = () => {
      if (!this.anyGesture) {
        this.anyGesture = true;
        if (this.onGesture) this.onGesture();
      }
    };
    window.addEventListener('keydown', (e) => {
      gesture();
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.joy.active = false; });

    const pos = (e) => {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    this.canvas.addEventListener('pointermove', (e) => {
      const p = pos(e);
      this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.seen = true;
      if (this.joy.active && e.pointerId === this.joy.id) {
        const dx = p.x - this.joy.ox, dy = p.y - this.joy.oy;
        const len = Math.hypot(dx, dy);
        const max = 56;
        const s = len > max ? max / len : 1;
        this.joy.dx = (dx * s) / max;
        this.joy.dy = (dy * s) / max;
      }
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      gesture();
      const p = pos(e);
      this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.down = true; this.mouse.seen = true;
      this.tapStart = { x: p.x, y: p.y, t: performance.now(), type: e.pointerType, button: e.button };
      if (e.pointerType === 'touch') {
        this.joy = { active: true, id: e.pointerId, ox: p.x, oy: p.y, dx: 0, dy: 0 };
      }
    });
    const release = (e) => {
      const p = pos(e);
      this.mouse.down = false;
      if (this.joy.active && e.pointerId === this.joy.id) {
        this.joy.active = false; this.joy.dx = 0; this.joy.dy = 0;
      }
      if (this.tapStart) {
        const moved = Math.hypot(p.x - this.tapStart.x, p.y - this.tapStart.y);
        const held = performance.now() - this.tapStart.t;
        // A click or a short tap is a "walk there" order. A joystick drag
        // is not.
        if (moved < 14 && held < 450) this.clickQueue.push({ x: p.x, y: p.y, button: this.tapStart.button ?? 0 });
        this.tapStart = null;
      }
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Movement intent in -1..1 on each axis.
  axis() {
    let x = 0, y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (x === 0 && y === 0 && this.joy.active) {
      x = this.joy.dx; y = this.joy.dy;
      if (Math.hypot(x, y) < 0.18) { x = 0; y = 0; }
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  dashHeld() { return this.keys.has('shift'); }
  wasPressed(...keys) { return keys.some((k) => this.pressed.has(k)); }
  takeClicks() { const c = this.clickQueue; this.clickQueue = []; return c; }
  endFrame() { this.pressed.clear(); }

  // Human-readable control summary for the title screen and pause panel.
  static helpLines() {
    return [
      ['WASD / Arrows', 'walk the halls'],
      ['Mouse click / tap', 'walk there, path drawn'],
      ['Shift', 'dash, drains stamina'],
      ['Space', 'drop a glow marker'],
      ['E / right-click', 'sonar: map + bearing'],
      ['M', 'open explored map'],
      ['P / Esc', 'pause'],
      ['R', 'restart depth'],
      ['N', 'mute / unmute'],
    ];
  }
}
