// render.js — drawing the flooded ruins: stone walls with moss and cracks,
// shimmering water floors, a swinging lantern, gloom wisps, the sealed
// gate, and a darkness layer the lantern light burns through.

import { TILE, cellCenter, toCell } from './world.js';
import { tileNoise, softNoise, clamp } from './rng.js';

export const PALETTE = {
  ink: '#eaf6f1',
  dim: '#9fc4bb',
  gold: '#ffd98a',
  goldDeep: '#f0a840',
  teal: '#7fe7d2',
  violet: '#b18cff',
  danger: '#ff7a7a',
  panel: 'rgba(6, 26, 34, 0.88)',
  panelEdge: 'rgba(127, 231, 210, 0.35)',
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dark = document.createElement('canvas');
    this.darkCtx = this.dark.getContext('2d');
    this.w = 0; this.h = 0; this.dpr = 1;
    this.cam = { x: 0, y: 0 };
    this.time = 0;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    for (const c of [this.canvas, this.dark]) {
      c.width = Math.round(this.w * this.dpr);
      c.height = Math.round(this.h * this.dpr);
    }
  }

  screenToWorld(sx, sy) {
    return { x: sx + this.cam.x - this.w / 2, y: sy + this.cam.y - this.h / 2 };
  }

  updateCamera(world, dt, snap = false) {
    const p = world.player;
    const lookX = p.x + p.vx * 0.22;
    const lookY = p.y + p.vy * 0.22;
    if (snap || this.cam.x === 0) {
      this.cam.x = lookX; this.cam.y = lookY;
    } else {
      const k = 1 - Math.exp(-dt * 5.2);
      this.cam.x += (lookX - this.cam.x) * k;
      this.cam.y += (lookY - this.cam.y) * k;
    }
    const mw = world.maze.cols * TILE, mh = world.maze.rows * TILE;
    if (mw > this.w) this.cam.x = clamp(this.cam.x, this.w / 2 - 40, mw - this.w / 2 + 40);
    else this.cam.x = mw / 2;
    if (mh > this.h) this.cam.y = clamp(this.cam.y, this.h / 2 - 40, mh - this.h / 2 + 40);
    else this.cam.y = mh / 2;
  }

  draw(world, dt) {
    this.time += dt;
    const { ctx, w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Deep water backdrop beyond the ruins.
    const bg = ctx.createRadialGradient(w / 2, h / 2, 80, w / 2, h / 2, Math.max(w, h) * 0.75);
    bg.addColorStop(0, '#0a303d');
    bg.addColorStop(0.55, '#06222d');
    bg.addColorStop(1, '#03141c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const shakeX = world.shake > 0 ? (Math.random() - 0.5) * world.shake : 0;
    const shakeY = world.shake > 0 ? (Math.random() - 0.5) * world.shake : 0;
    ctx.save();
    ctx.translate(w / 2 - this.cam.x + shakeX, h / 2 - this.cam.y + shakeY);
    this.drawFloor(world);
    this.drawPathLine(world);
    this.drawMarkers(world);
    this.drawPickups(world);
    this.drawGate(world);
    this.drawWalls(world);
    this.drawRipples(world);
    for (const wisp of world.wisps) this.drawWisp(world, wisp);
    this.drawKeeper(world);
    this.drawParticles(world);
    this.drawFireflies(world);
    ctx.restore();

    this.drawDarkness(world);
    if (world.flash > 0) {
      ctx.fillStyle = `rgba(177, 140, 255, ${(world.flash * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
    // Vignette.
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(1,8,12,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  visibleRange(world) {
    const x0 = Math.max(0, toCell(this.cam.x - this.w / 2) - 1);
    const y0 = Math.max(0, toCell(this.cam.y - this.h / 2) - 1);
    const x1 = Math.min(world.maze.cols - 1, toCell(this.cam.x + this.w / 2) + 1);
    const y1 = Math.min(world.maze.rows - 1, toCell(this.cam.y + this.h / 2) + 1);
    return { x0, y0, x1, y1 };
  }

  drawFloor(world) {
    const { ctx } = this;
    const { x0, y0, x1, y1 } = this.visibleRange(world);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x * TILE, py = y * TILE;
        const checker = (x + y) % 2 === 0;
        const n = tileNoise(x, y, world.depth);
        ctx.fillStyle = checker ? '#0d3a47' : '#0b3341';
        ctx.fillRect(px, py, TILE, TILE);
        // Sunken flagstone inlay.
        ctx.fillStyle = `rgba(190, 235, 220, ${0.03 + n * 0.035})`;
        ctx.fillRect(px + 5, py + 5, TILE - 10, TILE - 10);
        ctx.strokeStyle = 'rgba(4, 20, 28, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 5.5, py + 5.5, TILE - 11, TILE - 11);
        // Water shimmer drifting across the stone.
        const shimmer = softNoise(x * 0.8, y * 0.8, this.time * 0.55);
        if (shimmer > 0.62) {
          ctx.strokeStyle = `rgba(150, 230, 225, ${((shimmer - 0.62) * 0.55).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          const wy = py + 14 + n * 34;
          ctx.moveTo(px + 9, wy);
          ctx.quadraticCurveTo(px + TILE / 2, wy - 4 + shimmer * 6, px + TILE - 9, wy);
          ctx.stroke();
        }
        // Pebbles and shell flecks.
        if (n > 0.55) {
          ctx.fillStyle = 'rgba(210, 235, 220, 0.16)';
          for (let i = 0; i < 3; i++) {
            const qx = px + 10 + tileNoise(x, y, 10 + i) * (TILE - 20);
            const qy = py + 10 + tileNoise(x, y, 20 + i) * (TILE - 20);
            ctx.beginPath();
            ctx.arc(qx, qy, 1.4 + tileNoise(x, y, 30 + i) * 1.8, 0, 6.29);
            ctx.fill();
          }
        }
      }
    }
    // Start shrine: a worn ring where every descent begins.
    const sx = cellCenter(world.start.x), sy = cellCenter(world.start.y);
    ctx.strokeStyle = 'rgba(127, 231, 210, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy, 21, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = 'rgba(127, 231, 210, 0.18)';
    ctx.beginPath(); ctx.arc(sx, sy, 27, 0, 6.29); ctx.stroke();
  }

  drawWalls(world) {
    const { ctx } = this;
    const { x0, y0, x1, y1 } = this.visibleRange(world);
    const half = 8;
    const drawSegment = (ax, ay, bx, by, seedX, seedY) => {
      const horiz = ay === by;
      const x = Math.min(ax, bx) - (horiz ? half : half);
      const y = Math.min(ay, by) - half;
      const wdt = horiz ? Math.abs(bx - ax) + half * 2 : half * 2;
      const hgt = horiz ? half * 2 : Math.abs(by - ay) + half * 2;
      // Drop shadow into the water.
      ctx.fillStyle = 'rgba(2, 12, 18, 0.5)';
      roundRect(ctx, x + 3, y + 6, wdt, hgt, 7);
      ctx.fill();
      // Stone body with a lit top edge.
      const grad = horiz
        ? ctx.createLinearGradient(0, y, 0, y + hgt)
        : ctx.createLinearGradient(x, 0, x + wdt, 0);
      grad.addColorStop(0, '#4a7484');
      grad.addColorStop(0.35, '#35586a');
      grad.addColorStop(1, '#1d3747');
      ctx.fillStyle = grad;
      roundRect(ctx, x, y, wdt, hgt, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(170, 225, 215, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      if (horiz) { ctx.moveTo(x + 4, y + 2.5); ctx.lineTo(x + wdt - 4, y + 2.5); }
      else { ctx.moveTo(x + 2.5, y + 4); ctx.lineTo(x + 2.5, y + hgt - 4); }
      ctx.stroke();
      // Brick seams, moss and cracks, all hashed from the tile.
      const n = tileNoise(seedX, seedY, 77);
      ctx.strokeStyle = 'rgba(6, 24, 34, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (horiz) {
        const seam = x + wdt * (0.3 + n * 0.4);
        ctx.moveTo(seam, y + 2); ctx.lineTo(seam, y + hgt - 2);
      } else {
        const seam = y + hgt * (0.3 + n * 0.4);
        ctx.moveTo(x + 2, seam); ctx.lineTo(x + wdt - 2, seam);
      }
      ctx.stroke();
      if (n > 0.45) {
        ctx.fillStyle = `rgba(94, 190, 140, ${0.25 + n * 0.3})`;
        for (let i = 0; i < 4; i++) {
          const mx = x + 4 + tileNoise(seedX, seedY, 90 + i) * Math.max(4, wdt - 8);
          const my = y + 3 + tileNoise(seedX, seedY, 100 + i) * Math.max(4, hgt - 6);
          ctx.beginPath();
          ctx.arc(mx, my, 1.8 + tileNoise(seedX, seedY, 110 + i) * 2.6, 0, 6.29);
          ctx.fill();
        }
      }
    };
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x * TILE, py = y * TILE;
        if (world.maze.hasWall(x, y, 0)) drawSegment(px, py, px + TILE, py, x, y * 3);
        if (world.maze.hasWall(x, y, 3)) drawSegment(px, py, px, py + TILE, x * 3, y);
        if (y === world.maze.rows - 1 && world.maze.hasWall(x, y, 2)) {
          drawSegment(px, py + TILE, px + TILE, py + TILE, x, y * 3 + 1);
        }
        if (x === world.maze.cols - 1 && world.maze.hasWall(x, y, 1)) {
          drawSegment(px + TILE, py, px + TILE, py + TILE, x * 3 + 1, y);
        }
      }
    }
  }

  drawPathLine(world) {
    const p = world.player;
    if (!p.path || world.state !== 'play') return;
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 217, 138, 0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = 'round';
    ctx.lineDashOffset = -this.time * 26;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    for (let i = p.pathIndex; i < p.path.length; i++) {
      ctx.lineTo(cellCenter(p.path[i].x), cellCenter(p.path[i].y));
    }
    ctx.stroke();
    const end = p.path[p.path.length - 1];
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 217, 138, 0.9)';
    ctx.beginPath();
    ctx.arc(cellCenter(end.x), cellCenter(end.y), 8 + Math.sin(this.time * 5) * 2, 0, 6.29);
    ctx.stroke();
    ctx.restore();
  }

  drawMarkers(world) {
    const { ctx } = this;
    for (const m of world.markers) {
      const flicker = 0.85 + Math.sin(this.time * 9 + m.phase) * 0.15;
      const glow = ctx.createRadialGradient(m.x, m.y, 2, m.x, m.y, 44 * flicker);
      glow.addColorStop(0, 'rgba(255, 205, 110, 0.5)');
      glow.addColorStop(1, 'rgba(255, 205, 110, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(m.x, m.y, 44 * flicker, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(m.x - 2, m.y - 2, 4, 10);
      flame(ctx, m.x, m.y - 8, 7 * flicker, '#ffd98a', '#f07f2e');
    }
  }

  drawPickups(world) {
    const { ctx } = this;
    for (const s of world.shards) {
      if (s.taken) continue;
      const x = cellCenter(s.x);
      const y = cellCenter(s.y) + Math.sin(this.time * 2.4 + s.phase) * 4;
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 52);
      glow.addColorStop(0, 'rgba(255, 220, 140, 0.65)');
      glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 52, 0, 6.29); ctx.fill();
      // Rotating sun diamond with a bright core.
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(this.time * 1.6 + s.phase) * 0.35);
      const grad = ctx.createLinearGradient(0, -17, 0, 17);
      grad.addColorStop(0, '#fff3c4');
      grad.addColorStop(0.5, '#ffd98a');
      grad.addColorStop(1, '#e08a26');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(11, 0); ctx.lineTo(0, 18); ctx.lineTo(-11, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 250, 225, 0.95)';
      ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, 6.29); ctx.fill();
      ctx.restore();
      // Sparkle cross.
      const tw = 0.5 + 0.5 * Math.sin(this.time * 4 + s.phase * 2);
      ctx.strokeStyle = `rgba(255, 240, 190, ${(0.35 + tw * 0.5).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 20, y); ctx.lineTo(x + 20, y);
      ctx.moveTo(x, y - 20); ctx.lineTo(x, y + 20);
      ctx.stroke();
    }
    for (const f of world.flasks) {
      if (f.taken) continue;
      const x = cellCenter(f.x);
      const y = cellCenter(f.y) + Math.sin(this.time * 2 + f.phase) * 2.5;
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 34);
      glow.addColorStop(0, 'rgba(255, 179, 92, 0.45)');
      glow.addColorStop(1, 'rgba(255, 179, 92, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 34, 0, 6.29); ctx.fill();
      // Little oil bottle: round belly, neck, cork, amber fill.
      ctx.fillStyle = 'rgba(190, 230, 225, 0.28)';
      ctx.beginPath(); ctx.arc(x, y + 4, 10, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#f0a840';
      ctx.beginPath(); ctx.arc(x, y + 6.5, 8, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fill();
      ctx.fillStyle = 'rgba(190, 230, 225, 0.5)';
      ctx.fillRect(x - 3.5, y - 11, 7, 8);
      ctx.fillStyle = '#8a6238';
      ctx.fillRect(x - 4, y - 15, 8, 5);
      ctx.strokeStyle = 'rgba(230, 250, 245, 0.75)';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(x, y + 4, 10, 0, 6.29); ctx.stroke();
    }
  }

  drawGate(world) {
    const { ctx } = this;
    const x = cellCenter(world.gate.x);
    const y = cellCenter(world.gate.y);
    const open = world.gateOpen;
    // Light pillar so the way out reads from down the corridor.
    const pillar = ctx.createLinearGradient(0, y - 150, 0, y + 30);
    pillar.addColorStop(0, 'rgba(255, 233, 176, 0)');
    pillar.addColorStop(1, open ? 'rgba(255, 233, 176, 0.34)' : 'rgba(160, 190, 200, 0.16)');
    ctx.fillStyle = pillar;
    ctx.fillRect(x - 17, y - 150, 34, 180);
    // Stone arch.
    ctx.fillStyle = '#2c4a5a';
    roundRect(ctx, x - 27, y - 26, 11, 52, 4); ctx.fill();
    roundRect(ctx, x + 16, y - 26, 11, 52, 4); ctx.fill();
    ctx.fillStyle = '#3d6472';
    roundRect(ctx, x - 30, y - 36, 60, 14, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(170, 225, 215, 0.35)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, x - 30, y - 36, 60, 14, 6); ctx.stroke();
    // Portal surface.
    const pulse = 0.75 + Math.sin(this.time * 2.6) * 0.25;
    const portal = ctx.createRadialGradient(x, y, 3, x, y, 30);
    if (open) {
      portal.addColorStop(0, `rgba(255, 248, 220, ${0.95 * pulse})`);
      portal.addColorStop(0.55, 'rgba(255, 205, 110, 0.75)');
      portal.addColorStop(1, 'rgba(240, 140, 50, 0.12)');
    } else {
      portal.addColorStop(0, 'rgba(120, 160, 175, 0.5)');
      portal.addColorStop(1, 'rgba(40, 70, 90, 0.25)');
    }
    ctx.fillStyle = portal;
    ctx.beginPath();
    ctx.ellipse(x, y, 17, 26, 0, 0, 6.29);
    ctx.fill();
    if (!open) {
      // Sealing chains and the shard sockets that explain the lock.
      ctx.strokeStyle = 'rgba(20, 34, 44, 0.9)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(x - 18, y - 18); ctx.lineTo(x + 18, y + 14);
      ctx.moveTo(x + 18, y - 18); ctx.lineTo(x - 18, y + 14);
      ctx.stroke();
      const total = world.shards.length;
      for (let i = 0; i < total; i++) {
        const sx = x + (i - (total - 1) / 2) * 15;
        ctx.fillStyle = i < world.shardsGot ? '#ffd98a' : 'rgba(10, 26, 36, 0.85)';
        ctx.beginPath();
        ctx.moveTo(sx, y - 46); ctx.lineTo(sx + 5, y - 40); ctx.lineTo(sx, y - 34); ctx.lineTo(sx - 5, y - 40);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 217, 138, 0.8)';
        ctx.lineWidth = 1.1; ctx.stroke();
      }
    }
    // Hanging sign: the way out, named.
    ctx.fillStyle = 'rgba(8, 30, 40, 0.88)';
    roundRect(ctx, x - 27, y + 30, 54, 19, 6); ctx.fill();
    ctx.strokeStyle = open ? 'rgba(255, 217, 138, 0.9)' : 'rgba(159, 196, 187, 0.55)';
    ctx.lineWidth = 1.3;
    roundRect(ctx, x - 27, y + 30, 54, 19, 6); ctx.stroke();
    ctx.fillStyle = open ? '#ffe9b0' : '#cfe8e2';
    ctx.font = '700 11px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(open ? 'EXIT ▸' : 'GATE', x, y + 40);
  }

  drawWisp(world, w) {
    const { ctx } = this;
    const bob = Math.sin(this.time * 3.1 + w.phase) * 3.5;
    const x = w.x, y = w.y + bob;
    const hunting = w.state === 'hunt' && w.stun <= 0;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 46);
    glow.addColorStop(0, hunting ? 'rgba(255, 110, 150, 0.4)' : 'rgba(150, 110, 255, 0.34)');
    glow.addColorStop(1, 'rgba(120, 80, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, 46, 0, 6.29); ctx.fill();
    // A pointed gloom-flame: swirling tip, tattered trailing strands.
    const body = ctx.createRadialGradient(x - 4, y - 8, 3, x, y, 22);
    body.addColorStop(0, hunting ? '#e8b7ff' : '#c4a8ff');
    body.addColorStop(0.55, hunting ? '#9a4fd0' : '#6d4bb0');
    body.addColorStop(1, 'rgba(46, 26, 92, 0.92)');
    ctx.fillStyle = body;
    const tipSway = Math.sin(this.time * 4.2 + w.phase) * 4;
    ctx.beginPath();
    ctx.moveTo(x + tipSway, y - 24);
    ctx.quadraticCurveTo(x + 16, y - 8, x + 13, y + 6);
    for (let i = 0; i <= 4; i++) {
      const hx = x + 13 - i * 6.5;
      const hy = y + 15 + Math.sin(this.time * 7 + w.phase + i * 1.7) * 3.6 - (i % 2) * 4;
      ctx.lineTo(hx, hy);
    }
    ctx.quadraticCurveTo(x - 16, y - 8, x + tipSway, y - 24);
    ctx.fill();
    // Inner swirl.
    ctx.strokeStyle = 'rgba(240, 225, 255, 0.4)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y + 1, 7.5, this.time * 2 + w.phase, this.time * 2 + w.phase + 4.2);
    ctx.stroke();
    // Eyes track the keeper when hunting.
    const p = world.player;
    const look = Math.atan2(p.y - y, p.x - x);
    const ex = hunting ? Math.cos(look) * 3 : Math.sin(this.time * 1.3 + w.phase) * 2;
    const ey = hunting ? Math.sin(look) * 2 : 0;
    for (const side of [-1, 1]) {
      ctx.fillStyle = hunting ? '#ffe3ec' : '#efe6ff';
      ctx.beginPath();
      ctx.ellipse(x + side * 6 + ex, y - 5 + ey, 3.4, hunting ? 4.6 : 3.8, 0, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = '#241243';
      ctx.beginPath();
      ctx.arc(x + side * 6 + ex * 1.5, y - 5 + ey * 1.5, 1.7, 0, 6.29);
      ctx.fill();
    }
    if (hunting) {
      // Alert mark: the dead end you can feel coming.
      ctx.fillStyle = '#ffb3c8';
      ctx.font = '800 15px "Avenir Next", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', x, y - 27 + Math.sin(this.time * 8) * 1.6);
    }
    if (w.stun > 0) {
      ctx.strokeStyle = 'rgba(255, 233, 176, 0.8)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const a = this.time * 4 + i * 2.09;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 14, y - 18 + Math.sin(a) * 4, 2.2, 0, 6.29);
        ctx.stroke();
      }
    }
  }

  drawKeeper(world) {
    const { ctx } = this;
    const p = world.player;
    if (p.invuln > 0 && Math.floor(this.time * 14) % 2 === 0 && world.state === 'play') {
      ctx.globalAlpha = 0.45;
    }
    const moving = Math.hypot(p.vx, p.vy) > 24;
    const bob = moving ? Math.abs(Math.sin(p.walkPhase)) * 2.6 : Math.sin(this.time * 2) * 0.8;
    const x = p.x, y = p.y - bob;
    // Shadow and water ring.
    ctx.fillStyle = 'rgba(2, 12, 18, 0.5)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 15, 15, 6, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(160, 230, 225, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 15, 17 + Math.sin(this.time * 3) * 2, 7, 0, 0, 6.29);
    ctx.stroke();
    // Cloak.
    const sway = moving ? Math.sin(p.walkPhase) * 2.4 : 0;
    const cloak = ctx.createLinearGradient(0, y - 20, 0, y + 17);
    cloak.addColorStop(0, '#2e8f86');
    cloak.addColorStop(1, '#14524e');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(x, y - 19);
    ctx.quadraticCurveTo(x + 17, y - 8, x + 16 + sway, y + 16);
    ctx.quadraticCurveTo(x, y + 21, x - 16 + sway, y + 16);
    ctx.quadraticCurveTo(x - 17, y - 8, x, y - 19);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 245, 230, 0.4)';
    ctx.lineWidth = 1.3; ctx.stroke();
    // Scarf in lantern gold.
    ctx.fillStyle = '#f0a840';
    ctx.beginPath();
    ctx.ellipse(x, y - 9, 9.5, 4.4, 0, 0, 6.29);
    ctx.fill();
    // Pointed hood and face.
    ctx.fillStyle = '#1d6a63';
    ctx.beginPath();
    ctx.moveTo(x + 2, y - 30);
    ctx.quadraticCurveTo(x + 12, y - 20, x + 10.5, y - 10);
    ctx.quadraticCurveTo(x, y - 5, x - 10.5, y - 10);
    ctx.quadraticCurveTo(x - 11, y - 21, x + 2, y - 30);
    ctx.fill();
    ctx.fillStyle = '#f2c99a';
    ctx.beginPath(); ctx.arc(x, y - 14.5, 7.2, 0, 6.29); ctx.fill();
    const lookX = Math.cos(p.facing) * 2.2;
    const lookY = Math.sin(p.facing) * 1.4;
    ctx.fillStyle = '#26313a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + side * 3 + lookX, y - 15 + lookY, 1.35, 0, 6.29);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(120, 70, 40, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x + lookX, y - 11.6 + lookY, 2.6, 0.25, Math.PI - 0.25);
    ctx.stroke();
    // The lantern, swinging from the forward hand.
    const swing = Math.sin(p.walkPhase * 0.9) * (moving ? 0.4 : 0.14);
    const hx = x + Math.cos(p.facing) * 13;
    const hy = y + 2 + Math.sin(p.facing) * 7;
    const lx = hx + Math.sin(swing) * 7;
    const ly = hy + 13 + Math.cos(swing) * 2;
    ctx.strokeStyle = '#caa15e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(lx, ly - 8); ctx.stroke();
    const flicker = 0.88 + Math.sin(this.time * 11) * 0.07 + Math.sin(this.time * 23.7) * 0.05;
    const lampGlow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 40 * flicker);
    lampGlow.addColorStop(0, 'rgba(255, 214, 130, 0.75)');
    lampGlow.addColorStop(1, 'rgba(255, 180, 80, 0)');
    ctx.fillStyle = lampGlow;
    ctx.beginPath(); ctx.arc(lx, ly, 40 * flicker, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#3a2c1c';
    roundRect(ctx, lx - 6.5, ly - 8.5, 13, 17, 3); ctx.fill();
    ctx.fillStyle = `rgba(255, 222, 150, ${(0.92 * flicker).toFixed(3)})`;
    roundRect(ctx, lx - 4.2, ly - 5.6, 8.4, 11.4, 2); ctx.fill();
    flame(ctx, lx, ly + 1.5, 5.4 * flicker, '#fff3c4', '#f07f2e');
    ctx.globalAlpha = 1;
  }

  drawRipples(world) {
    const { ctx } = this;
    for (const r of world.ripples) {
      const life = r.sonar ? 1.5 : 0.8;
      const a = clamp(1 - r.t / life, 0, 1);
      ctx.strokeStyle = r.sonar
        ? `rgba(127, 231, 210, ${(a * 0.65).toFixed(3)})`
        : `rgba(170, 235, 230, ${(a * 0.4).toFixed(3)})`;
      ctx.lineWidth = r.sonar ? 3 : 1.8;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * (r.sonar ? 0.96 : 0.42), 0, 0, 6.29);
      ctx.stroke();
      if (r.sonar) {
        ctx.strokeStyle = `rgba(255, 233, 176, ${(a * 0.4).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, r.r * 0.72, r.r * 0.69, 0, 0, 6.29);
        ctx.stroke();
      }
    }
  }

  drawParticles(world) {
    const { ctx } = this;
    for (const pt of world.particles) {
      const a = clamp(1 - pt.t / pt.life, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.5 + a * 0.5), 0, 6.29);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawFireflies(world) {
    const { ctx } = this;
    const { x0, y0, x1, y1 } = this.visibleRange(world);
    for (let i = 0; i < 26; i++) {
      const fx = (tileNoise(i, 7, 5) * world.maze.cols * TILE +
        Math.sin(this.time * 0.24 + i * 2.4) * 46);
      const fy = (tileNoise(i, 13, 9) * world.maze.rows * TILE +
        Math.cos(this.time * 0.19 + i * 1.9) * 38);
      if (fx < x0 * TILE - 60 || fx > (x1 + 1) * TILE + 60) continue;
      if (fy < y0 * TILE - 60 || fy > (y1 + 1) * TILE + 60) continue;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(this.time * 1.7 + i * 2.9));
      ctx.fillStyle = `rgba(190, 255, 205, ${(tw * 0.55).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.9, 0, 6.29);
      ctx.fill();
    }
  }

  // The darkness layer: a deep-water gloom with holes burned by every
  // light source. Title screen keeps it gentler so the maze reads.
  drawDarkness(world) {
    const { darkCtx: d, w, h, dpr } = this;
    d.setTransform(dpr, 0, 0, dpr, 0, 0);
    d.clearRect(0, 0, w, h);
    const title = world.state === 'title';
    const alpha = title ? 0.34 : world.params.darkness * (1.12 - (world.oil / 100) * 0.34);
    d.fillStyle = `rgba(2, 13, 20, ${clamp(alpha, 0.2, 0.9).toFixed(3)})`;
    d.fillRect(0, 0, w, h);
    d.globalCompositeOperation = 'destination-out';
    const burn = (wx, wy, radius, strength) => {
      const sx = wx - this.cam.x + w / 2;
      const sy = wy - this.cam.y + h / 2;
      if (sx < -radius || sy < -radius || sx > w + radius || sy > h + radius) return;
      const g = d.createRadialGradient(sx, sy, radius * 0.12, sx, sy, radius);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(0.62, `rgba(0,0,0,${strength * 0.72})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g;
      d.beginPath(); d.arc(sx, sy, radius, 0, 6.29); d.fill();
    };
    const p = world.player;
    const flicker = 0.94 + Math.sin(this.time * 9.3) * 0.035 + Math.sin(this.time * 21.7) * 0.025;
    const lanternR = (title ? 430 : 208 + (world.oil / 100) * 148) * flicker;
    burn(p.x, p.y, lanternR, 0.98);
    burn(cellCenter(world.gate.x), cellCenter(world.gate.y), world.gateOpen ? 210 : 120, 0.85);
    for (const s of world.shards) if (!s.taken) burn(cellCenter(s.x), cellCenter(s.y), 105, 0.8);
    for (const f of world.flasks) if (!f.taken) burn(cellCenter(f.x), cellCenter(f.y), 66, 0.65);
    for (const m of world.markers) burn(m.x, m.y, 92, 0.8);
    for (const wisp of world.wisps) burn(wisp.x, wisp.y, 74, 0.55);
    if (world.sonarT > 0) burn(p.x, p.y, TILE * 6.5, 0.5 * clamp(world.sonarT / 2.6, 0, 1));
    d.globalCompositeOperation = 'source-over';
    this.ctx.drawImage(this.dark, 0, 0, w, h);
  }

  // Bearing arrow toward the gate while sonar rings, or once it is open.
  drawGateBearing(world) {
    if (world.state !== 'play') return;
    if (!world.gateOpen && world.sonarT <= 0) return;
    const { ctx, w, h } = this;
    const p = world.player;
    const gx = cellCenter(world.gate.x), gy = cellCenter(world.gate.y);
    const sx = gx - this.cam.x + w / 2;
    const sy = gy - this.cam.y + h / 2;
    if (sx > 30 && sx < w - 30 && sy > 30 && sy < h - 30) return;
    const angle = Math.atan2(gy - p.y, gx - p.x);
    const px = p.x - this.cam.x + w / 2;
    const py = p.y - this.cam.y + h / 2;
    const ax = px + Math.cos(angle) * 74;
    const ay = py + Math.sin(angle) * 74;
    const fade = world.gateOpen ? 0.9 : clamp(world.sonarT / 2.6, 0, 1);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.moveTo(13, 0); ctx.lineTo(-7, -7.5); ctx.lineTo(-3, 0); ctx.lineTo(-7, 7.5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function flame(ctx, x, y, size, core, edge) {
  const grad = ctx.createRadialGradient(x, y, 0.5, x, y, size * 1.5);
  grad.addColorStop(0, core);
  grad.addColorStop(0.55, edge);
  grad.addColorStop(1, 'rgba(240, 127, 46, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x, y - size * 1.7);
  ctx.quadraticCurveTo(x + size * 0.95, y - size * 0.2, x + size * 0.55, y + size * 0.75);
  ctx.quadraticCurveTo(x, y + size * 1.15, x - size * 0.55, y + size * 0.75);
  ctx.quadraticCurveTo(x - size * 0.95, y - size * 0.2, x, y - size * 1.7);
  ctx.fill();
}
