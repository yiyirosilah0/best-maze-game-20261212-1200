// world.js — the sunken ruins themselves: level generation, the keeper,
// gloom wisps, sun shards, lantern oil, glow markers, sonar, particles,
// scoring, and every rule that makes a wrong turn cost something.

import { Maze, CARVERS, braid, distanceField, farthestCell, deadEnds, findPath, hasLineOfSight } from './maze.js';
import { Rng, clamp, dist2 } from './rng.js';

export const TILE = 64;
export const DIFFICULTIES = [
  { id: 'calm', label: 'Calm Water', oilDrain: 0.42, wispSpeed: 0.86, hearts: 4, note: 'a gentle first dive' },
  { id: 'standard', label: 'Standard', oilDrain: 0.58, wispSpeed: 1.0, hearts: 3, note: 'the intended descent' },
  { id: 'deep', label: 'The Deep', oilDrain: 0.78, wispSpeed: 1.14, hearts: 3, note: 'dark, hungry, honest' },
];

export const cellCenter = (c) => (c + 0.5) * TILE;
export const toCell = (px) => Math.floor(px / TILE);

export class World {
  constructor({ seed = 1, difficulty = 1 } = {}) {
    this.baseSeed = seed;
    this.difficulty = DIFFICULTIES[difficulty] ?? DIFFICULTIES[1];
    this.depth = 0;
    this.score = 0;
    this.totalTime = 0;
    this.totalSteps = 0;
    this.state = 'title'; // title | play | clear | over
    this.events = [];
    this.message = '';
    this.messageT = 0;
    this.newLevel(1);
  }

  emit(name, data) { this.events.push({ name, data }); }
  say(text, seconds = 3.2) { this.message = text; this.messageT = seconds; }

  levelParams(depth) {
    const cols = Math.min(13 + (depth - 1) * 2, 33);
    const rows = Math.min(11 + (depth - 1) * 2, 27);
    return {
      cols, rows,
      carver: CARVERS[(depth - 1) % CARVERS.length],
      braid: Math.min(0.12 + depth * 0.05, 0.55),
      shards: depth >= 5 ? 4 : 3,
      flasks: 3 + Math.floor(depth / 2),
      wisps: Math.min(1 + depth, 8),
      darkness: clamp(0.52 + depth * 0.045, 0.52, 0.86),
    };
  }

  newLevel(depth) {
    this.depth = depth;
    const p = this.levelParams(depth);
    this.params = p;
    const rng = new Rng(this.baseSeed * 100003 + depth * 9176);
    this.rng = rng;
    const maze = new Maze(p.cols, p.rows);
    p.carver.carve(maze, rng);
    braid(maze, rng, p.braid);
    this.maze = maze;

    this.start = { x: 0, y: p.rows - 1 };
    const far = farthestCell(maze, this.start.x, this.start.y);
    this.gate = { x: far.x, y: far.y };
    this.gateOpen = false;
    this.gateAnnounced = false;
    const distFromStart = distanceField(maze, this.start.x, this.start.y);
    const distFromGate = distanceField(maze, this.gate.x, this.gate.y);

    // Sun shards hide in far dead ends: the maze must be read, not rushed.
    const ends = deadEnds(maze)
      .filter((c) => !(c.x === this.start.x && c.y === this.start.y))
      .filter((c) => !(c.x === this.gate.x && c.y === this.gate.y))
      .sort((a, b) => distFromStart[maze.index(b.x, b.y)] - distFromStart[maze.index(a.x, a.y)]);
    this.shards = [];
    const used = new Set([maze.index(this.start.x, this.start.y), maze.index(this.gate.x, this.gate.y)]);
    for (const end of ends) {
      if (this.shards.length >= p.shards) break;
      const tooClose = this.shards.some((s) => Math.abs(s.x - end.x) + Math.abs(s.y - end.y) < 5);
      if (tooClose) continue;
      this.shards.push({ x: end.x, y: end.y, taken: false, phase: rng.range(0, 6.28) });
      used.add(maze.index(end.x, end.y));
    }
    while (this.shards.length < p.shards) {
      const x = rng.int(0, p.cols - 1), y = rng.int(0, p.rows - 1);
      if (used.has(maze.index(x, y)) || distFromStart[maze.index(x, y)] < 8) continue;
      this.shards.push({ x, y, taken: false, phase: rng.range(0, 6.28) });
      used.add(maze.index(x, y));
    }

    // Oil flasks reward exploring side passages.
    this.flasks = [];
    let guard = 0;
    while (this.flasks.length < p.flasks && guard++ < 400) {
      const x = rng.int(0, p.cols - 1), y = rng.int(0, p.rows - 1);
      const i = maze.index(x, y);
      if (used.has(i) || distFromStart[i] < 5) continue;
      this.flasks.push({ x, y, taken: false, phase: rng.range(0, 6.28) });
      used.add(i);
    }

    // The keeper.
    this.player = {
      x: cellCenter(this.start.x), y: cellCenter(this.start.y),
      vx: 0, vy: 0, r: 15, facing: -Math.PI / 2,
      walkPhase: 0, invuln: 0, stamina: 1, dashing: false,
      path: null, pathIndex: 0,
    };
    this.hearts = this.difficulty.hearts;
    this.oil = 100;
    this.markersLeft = 8;
    this.markers = [];
    this.sonarT = 0;
    this.sonarCooldown = 0;
    this.levelTime = 0;
    this.levelSteps = 0;
    this.shardsGot = 0;
    this.explored = new Uint8Array(p.cols * p.rows);
    this.particles = [];
    this.ripples = [];
    this.shake = 0;
    this.flash = 0;
    this.stepAccum = 0;
    this.bumpCooldown = 0;
    this.gateMsgCooldown = 0;
    this.clearStats = null;

    // Gloom wisps nest far from the start, near the routes that matter.
    this.wisps = [];
    guard = 0;
    while (this.wisps.length < p.wisps && guard++ < 600) {
      const x = rng.int(0, p.cols - 1), y = rng.int(0, p.rows - 1);
      if (distFromStart[maze.index(x, y)] < 10) continue;
      if (this.wisps.some((w) => Math.abs(w.cx - x) + Math.abs(w.cy - y) < 6)) continue;
      this.wisps.push({
        x: cellCenter(x), y: cellCenter(y), cx: x, cy: y,
        vx: 0, vy: 0, state: 'wander', path: null, pathIndex: 0,
        repath: rng.range(0, 1), stun: 0, phase: rng.range(0, 6.28),
        alert: 0,
      });
    }
    this.revealAround(this.start.x, this.start.y, 2.6);
    this.say(
      depth === 1
        ? 'Gather the sun shards. The gate will not open without them.'
        : `Depth ${depth} — ${p.carver.label}. The dark is thicker here.`,
      4.5,
    );
  }

  revealAround(cx, cy, radius) {
    const r = Math.ceil(radius);
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (!this.maze.inside(x, y)) continue;
        if (Math.hypot(x - cx, y - cy) <= radius) {
          this.explored[this.maze.index(x, y)] = 1;
        }
      }
    }
  }

  exploredFraction() {
    let n = 0;
    for (const v of this.explored) n += v;
    return n / this.explored.length;
  }

  // Circle vs wall segments. Walls are thick in the render, so collision
  // keeps the keeper a body-radius away from each wall line.
  collide(px, py, r) {
    const cx = toCell(px), cy = toCell(py);
    let x = px, y = py, hit = false;
    for (let gy = cy - 1; gy <= cy + 1; gy++) {
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        if (!this.maze.inside(gx, gy)) continue;
        const walls = [
          [0, gx * TILE, gy * TILE, (gx + 1) * TILE, gy * TILE],
          [1, (gx + 1) * TILE, gy * TILE, (gx + 1) * TILE, (gy + 1) * TILE],
          [2, gx * TILE, (gy + 1) * TILE, (gx + 1) * TILE, (gy + 1) * TILE],
          [3, gx * TILE, gy * TILE, gx * TILE, (gy + 1) * TILE],
        ];
        for (const [d, x1, y1, x2, y2] of walls) {
          if (!this.maze.hasWall(gx, gy, d)) continue;
          const dx = x2 - x1, dy = y2 - y1;
          const len2 = dx * dx + dy * dy;
          let t = ((x - x1) * dx + (y - y1) * dy) / len2;
          t = clamp(t, 0, 1);
          const qx = x1 + dx * t, qy = y1 + dy * t;
          const ox = x - qx, oy = y - qy;
          const d2 = ox * ox + oy * oy;
          const min = r + 7; // half the drawn wall thickness
          if (d2 < min * min && d2 > 0.0001) {
            const dLen = Math.sqrt(d2);
            x = qx + (ox / dLen) * min;
            y = qy + (oy / dLen) * min;
            hit = true;
          } else if (d2 <= 0.0001) {
            x += min; hit = true;
          }
        }
      }
    }
    x = clamp(x, r + 4, this.maze.cols * TILE - r - 4);
    y = clamp(y, r + 4, this.maze.rows * TILE - r - 4);
    return { x, y, hit };
  }

  orderMoveTo(cellX, cellY) {
    if (!this.maze.inside(cellX, cellY)) return false;
    const p = this.player;
    const path = findPath(this.maze, toCell(p.x), toCell(p.y), cellX, cellY);
    if (!path || path.length < 2) return false;
    p.path = path;
    p.pathIndex = 1;
    this.emit('path');
    return true;
  }

  dropMarker() {
    if (this.markersLeft <= 0) {
      this.say('No glow markers left. Sonar still works — it costs oil.');
      return;
    }
    this.markersLeft--;
    this.markers.push({ x: this.player.x, y: this.player.y, phase: Math.random() * 6.28 });
    this.emit('marker');
    this.burst(this.player.x, this.player.y, 10, '#ffd98a', 60);
  }

  sonar() {
    if (this.sonarCooldown > 0) return;
    if (this.oil < 6) {
      this.say('Too little oil for a sonar pulse.');
      return;
    }
    this.oil -= 5;
    this.sonarCooldown = 4;
    this.sonarT = 2.6;
    const cx = toCell(this.player.x), cy = toCell(this.player.y);
    this.revealAround(cx, cy, 6.5);
    // The pulse wakes every wisp within earshot: information has a price.
    for (const w of this.wisps) {
      if (dist2(w.x, w.y, this.player.x, this.player.y) < (7 * TILE) ** 2) {
        w.state = 'hunt';
        w.repath = 0;
      }
    }
    this.emit('sonar');
    this.ripples.push({ x: this.player.x, y: this.player.y, r: 10, max: TILE * 6.5, t: 0, sonar: true });
  }

  burst(x, y, count, color, speed = 110, life = 0.7) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.9);
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 24,
        t: 0, life: life * (0.6 + Math.random() * 0.8), color,
        size: 1.6 + Math.random() * 2.6,
      });
    }
  }

  update(dt, input) {
    this.events.length = 0;
    if (this.messageT > 0) this.messageT -= dt;
    this.shake = Math.max(0, this.shake - dt * 26);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.updateParticles(dt);
    if (this.state !== 'play') return;

    this.levelTime += dt;
    this.totalTime += dt;
    this.sonarCooldown = Math.max(0, this.sonarCooldown - dt);
    this.sonarT = Math.max(0, this.sonarT - dt);
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    this.gateMsgCooldown = Math.max(0, this.gateMsgCooldown - dt);

    // Lantern oil is the clock that matters: darkness grows as it falls.
    this.oil -= this.difficulty.oilDrain * dt * (this.player.dashing ? 1.35 : 1);
    if (this.oil <= 0) {
      this.oil = 0;
      this.gameOver('The lantern died, and the dark kept the rest.');
      return;
    }

    this.updatePlayer(dt, input);
    this.updateWisps(dt);
    this.checkPickups();
    this.checkGate();
  }

  updatePlayer(dt, input) {
    const p = this.player;
    p.invuln = Math.max(0, p.invuln - dt);
    const axis = input.axis();
    const manual = Math.hypot(axis.x, axis.y) > 0.05;
    if (manual) p.path = null;

    let wantX = axis.x, wantY = axis.y;
    if (!manual && p.path) {
      const target = p.path[p.pathIndex];
      if (!target) { p.path = null; }
      else {
        const tx = cellCenter(target.x), ty = cellCenter(target.y);
        const dx = tx - p.x, dy = ty - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 9) {
          p.pathIndex++;
          if (p.pathIndex >= p.path.length) p.path = null;
        } else {
          wantX = dx / d; wantY = dy / d;
        }
      }
    }

    const wantDash = input.dashHeld() && (manual || p.path) && p.stamina > 0.02;
    if (wantDash && !p.dashing) this.emit('dash');
    p.dashing = wantDash;
    p.stamina = clamp(p.stamina + (wantDash ? -dt * 0.42 : dt * 0.3), 0, 1);

    const speed = wantDash ? 348 : 218;
    const accel = 1 - Math.exp(-dt * 11);
    p.vx += (wantX * speed - p.vx) * accel;
    p.vy += (wantY * speed - p.vy) * accel;
    const beforeX = p.x, beforeY = p.y;
    const moved = this.collide(p.x + p.vx * dt, p.y + p.vy * dt, p.r);
    p.x = moved.x; p.y = moved.y;
    if (moved.hit && Math.hypot(p.vx, p.vy) > 150 && this.bumpCooldown <= 0) {
      this.emit('bump');
      this.bumpCooldown = 0.35;
      this.shake = Math.max(this.shake, 2.2);
    }
    const travelled = Math.hypot(p.x - beforeX, p.y - beforeY);
    this.levelSteps += travelled / TILE;
    this.totalSteps += travelled / TILE;
    if (travelled > 0.4) {
      p.facing = Math.atan2(p.y - beforeY, p.x - beforeX);
      p.walkPhase += dt * (p.dashing ? 15 : 10.5);
      this.stepAccum += travelled;
      if (this.stepAccum > TILE * 0.52) {
        this.stepAccum = 0;
        this.emit('step');
        this.ripples.push({ x: p.x, y: p.y + 10, r: 4, max: 30, t: 0 });
      }
    }
    const lightCells = 1.6 + (this.oil / 100) * 2.1;
    this.revealAround(toCell(p.x), toCell(p.y), lightCells);
  }

  updateWisps(dt) {
    const p = this.player;
    const pcx = toCell(p.x), pcy = toCell(p.y);
    for (const w of this.wisps) {
      w.cx = toCell(w.x); w.cy = toCell(w.y);
      w.stun = Math.max(0, w.stun - dt);
      const seePlayer =
        hasLineOfSight(this.maze, w.cx, w.cy, pcx, pcy) &&
        dist2(w.x, w.y, p.x, p.y) < (5.2 * TILE) ** 2;
      const nearPlayer = dist2(w.x, w.y, p.x, p.y) < (1.7 * TILE) ** 2;
      if ((seePlayer || nearPlayer) && w.stun <= 0) {
        if (w.state !== 'hunt') this.emit('wispNear');
        w.state = 'hunt';
        w.alert = 1;
      } else if (w.state === 'hunt' && !seePlayer && dist2(w.x, w.y, p.x, p.y) > (7 * TILE) ** 2) {
        w.state = 'wander';
        w.alert = 0;
      }
      w.alert = clamp(w.alert + (w.state === 'hunt' ? dt * 3 : -dt * 1.4), 0, 1);

      w.repath -= dt;
      if (w.repath <= 0 && w.stun <= 0) {
        w.repath = w.state === 'hunt' ? 0.45 : 1.6;
        let tx, ty;
        if (w.state === 'hunt') { tx = pcx; ty = pcy; }
        else {
          tx = clamp(w.cx + this.rng.int(-6, 6), 0, this.maze.cols - 1);
          ty = clamp(w.cy + this.rng.int(-6, 6), 0, this.maze.rows - 1);
        }
        const path = findPath(this.maze, w.cx, w.cy, tx, ty);
        if (path && path.length > 1) { w.path = path; w.pathIndex = 1; }
      }

      let tx = null, ty = null;
      if (w.state === 'hunt' && dist2(w.x, w.y, p.x, p.y) < (1.35 * TILE) ** 2 && seePlayer) {
        tx = p.x; ty = p.y;
      } else if (w.path && w.path[w.pathIndex]) {
        tx = cellCenter(w.path[w.pathIndex].x);
        ty = cellCenter(w.path[w.pathIndex].y);
        if (Math.hypot(tx - w.x, ty - w.y) < 8) w.pathIndex++;
      }
      if (tx !== null && w.stun <= 0) {
        const dx = tx - w.x, dy = ty - w.y;
        const d = Math.hypot(dx, dy) || 1;
        const speed = (w.state === 'hunt' ? 228 : 118) * this.difficulty.wispSpeed;
        w.vx += ((dx / d) * speed - w.vx) * (1 - Math.exp(-dt * 4.5));
        w.vy += ((dy / d) * speed - w.vy) * (1 - Math.exp(-dt * 4.5));
      } else {
        w.vx *= Math.exp(-dt * 3);
        w.vy *= Math.exp(-dt * 3);
      }
      const moved = this.collide(w.x + w.vx * dt, w.y + w.vy * dt, 13);
      w.x = moved.x; w.y = moved.y;

      // A touch costs a heart, oil, and your footing.
      if (p.invuln <= 0 && dist2(w.x, w.y, p.x, p.y) < 30 * 30) {
        this.hearts--;
        this.oil = Math.max(1, this.oil - 11);
        p.invuln = 2.2;
        w.stun = 2.6;
        w.state = 'wander';
        const dx = p.x - w.x, dy = p.y - w.y;
        const d = Math.hypot(dx, dy) || 1;
        const knocked = this.collide(p.x + (dx / d) * TILE * 0.9, p.y + (dy / d) * TILE * 0.9, p.r);
        p.x = knocked.x; p.y = knocked.y;
        p.path = null;
        this.shake = 9;
        this.flash = 0.85;
        this.burst(p.x, p.y, 22, '#b18cff', 170, 0.8);
        this.emit('caught');
        if (this.hearts <= 0) {
          this.gameOver('The wisps drank the last of the light.');
          return;
        }
        this.say('A gloom wisp tore at the lantern! Oil spilled, heart lost.');
      }
    }
  }

  checkPickups() {
    const p = this.player;
    for (const s of this.shards) {
      if (s.taken) continue;
      if (dist2(p.x, p.y, cellCenter(s.x), cellCenter(s.y)) < 34 * 34) {
        s.taken = true;
        this.shardsGot++;
        this.score += 250;
        this.emit('shard', this.shardsGot - 1);
        this.burst(cellCenter(s.x), cellCenter(s.y), 30, '#ffd98a', 150, 0.95);
        this.ripples.push({ x: cellCenter(s.x), y: cellCenter(s.y), r: 6, max: 90, t: 0 });
        if (this.shardsGot >= this.shards.length) {
          this.gateOpen = true;
          this.emit('gateOpen');
          this.say('Every shard gathered. The gate is open — follow its light!');
        } else {
          this.say(`Sun shard ${this.shardsGot} of ${this.shards.length}. The gate still sleeps.`);
        }
      }
    }
    for (const f of this.flasks) {
      if (f.taken) continue;
      if (dist2(p.x, p.y, cellCenter(f.x), cellCenter(f.y)) < 32 * 32) {
        f.taken = true;
        this.oil = clamp(this.oil + 34, 0, 100);
        this.score += 40;
        this.emit('oil');
        this.burst(cellCenter(f.x), cellCenter(f.y), 16, '#ffb35c', 100, 0.7);
        this.say('Lantern oil topped up.');
      }
    }
  }

  checkGate() {
    const p = this.player;
    const gx = cellCenter(this.gate.x), gy = cellCenter(this.gate.y);
    if (dist2(p.x, p.y, gx, gy) > 36 * 36) return;
    if (!this.gateOpen) {
      if (this.gateMsgCooldown <= 0) {
        this.gateMsgCooldown = 2.4;
        this.emit('gateLocked');
        const left = this.shards.length - this.shardsGot;
        this.say(`The gate is sealed. ${left} sun shard${left === 1 ? '' : 's'} still missing.`);
      }
      return;
    }
    const timeBonus = Math.max(0, Math.round(900 - this.levelTime * 3));
    const oilBonus = Math.round(this.oil * 4);
    const depthBonus = this.depth * 500;
    const gained = timeBonus + oilBonus + depthBonus;
    this.score += gained;
    this.clearStats = {
      depth: this.depth,
      time: this.levelTime,
      steps: Math.round(this.levelSteps),
      explored: this.exploredFraction(),
      timeBonus, oilBonus, depthBonus, gained,
      score: this.score,
    };
    this.state = 'clear';
    this.emit('levelClear');
    this.burst(gx, gy, 70, '#ffe9b0', 230, 1.3);
    this.burst(gx, gy, 40, '#7fe7d2', 170, 1.1);
  }

  gameOver(reason) {
    this.state = 'over';
    this.overReason = reason;
    this.emit('gameOver');
  }

  nextDepth() {
    this.newLevel(this.depth + 1);
    this.state = 'play';
  }

  restartRun() {
    this.score = 0;
    this.totalTime = 0;
    this.totalSteps = 0;
    this.newLevel(1);
    this.state = 'play';
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.t += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-dt * 2.4);
      pt.vy = pt.vy * Math.exp(-dt * 2.4) - 18 * dt;
    }
    this.particles = this.particles.filter((pt) => pt.t < pt.life);
    for (const r of this.ripples) {
      r.t += dt;
      r.r += (r.max - r.r) * Math.min(1, dt * (r.sonar ? 2.2 : 5));
    }
    this.ripples = this.ripples.filter((r) => r.t < (r.sonar ? 1.5 : 0.8));
  }
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const tenth = Math.floor((seconds % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenth}`;
}
