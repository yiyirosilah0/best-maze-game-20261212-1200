// hud.js — everything the keeper reads at a glance: depth, timer, steps,
// score, shard pips, lantern oil, hearts, the explored minimap, the big
// map, and the title / pause / clear / game-over panels with their buttons.

import { TILE, formatTime, DIFFICULTIES } from './world.js';
import { PALETTE, roundRect, flame } from './render.js';
import { Input } from './input.js';
import { clamp } from './rng.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

export class Hud {
  constructor() {
    this.buttons = [];
    this.time = 0;
  }

  panel(ctx, x, y, w, h, alpha = 0.88) {
    ctx.fillStyle = `rgba(6, 26, 34, ${alpha})`;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.4;
    roundRect(ctx, x, y, w, h, 14);
    ctx.stroke();
  }

  button(ctx, id, x, y, w, h, label, { primary = false, selected = false, mouse = null } = {}) {
    const hover = mouse && mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
    this.buttons.push({ id, x, y, w, h });
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    if (primary) {
      grad.addColorStop(0, hover ? '#ffe2a0' : '#ffd98a');
      grad.addColorStop(1, hover ? '#f5b84e' : '#e89a34');
    } else if (selected) {
      grad.addColorStop(0, 'rgba(46, 143, 134, 0.95)');
      grad.addColorStop(1, 'rgba(20, 82, 78, 0.95)');
    } else {
      grad.addColorStop(0, hover ? 'rgba(38, 84, 98, 0.95)' : 'rgba(20, 52, 66, 0.92)');
      grad.addColorStop(1, 'rgba(10, 34, 46, 0.92)');
    }
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w, h, 11);
    ctx.fill();
    ctx.strokeStyle = primary ? 'rgba(255, 246, 220, 0.95)' : PALETTE.panelEdge;
    ctx.lineWidth = selected ? 2.2 : 1.3;
    roundRect(ctx, x, y, w, h, 11);
    ctx.stroke();
    ctx.fillStyle = primary ? '#3a2708' : PALETTE.ink;
    ctx.font = `700 ${h > 46 ? 19 : 15.5}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    return hover;
  }

  hitButton(x, y) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    }
    return null;
  }

  draw(ctx, w, h, world, ui, dt) {
    this.time += dt;
    this.buttons = [];
    if (ui.screen === 'title') this.drawTitle(ctx, w, h, world, ui);
    else {
      this.drawPlayHud(ctx, w, h, world, ui);
      if (ui.mapOpen) this.drawBigMap(ctx, w, h, world);
      if (ui.screen === 'pause') this.drawPause(ctx, w, h, ui);
      if (world.state === 'clear') this.drawClear(ctx, w, h, world, ui);
      if (world.state === 'over') this.drawOver(ctx, w, h, world, ui);
    }
    if (ui.joy?.active) this.drawJoystick(ctx, ui.joy);
  }

  drawPlayHud(ctx, w, h, world, ui) {
    // Top-left: the run, timed and counted.
    this.panel(ctx, 14, 14, 252, 86);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 21px ${FONT}`;
    ctx.fillText(`DEPTH ${world.depth}`, 28, 42);
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillText(world.params.carver.label.toUpperCase(), 142, 42);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText(`⏱ ${formatTime(world.levelTime)}`, 28, 68);
    ctx.fillText(`👣 ${Math.floor(world.levelSteps)} steps`, 128, 68);
    ctx.fillStyle = PALETTE.teal;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`Score ${world.score.toLocaleString('en-US')}`, 28, 90);
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillText(`map ${Math.round(world.exploredFraction() * 100)}%`, 168, 90);

    // Top-centre: shard pips and the gate's state.
    const total = world.shards.length;
    const pw = 196, px = w / 2 - pw / 2;
    this.panel(ctx, px, 14, pw, 56);
    for (let i = 0; i < total; i++) {
      const sx = px + pw / 2 + (i - (total - 1) / 2) * 34;
      const got = i < world.shardsGot;
      ctx.fillStyle = got ? PALETTE.gold : 'rgba(120, 160, 170, 0.35)';
      ctx.beginPath();
      ctx.moveTo(sx, 24); ctx.lineTo(sx + 9, 37); ctx.lineTo(sx, 50); ctx.lineTo(sx - 9, 37);
      ctx.closePath(); ctx.fill();
      if (got) {
        ctx.fillStyle = '#fffbe8';
        ctx.beginPath(); ctx.arc(sx, 37, 3, 0, 6.29); ctx.fill();
      }
    }
    ctx.fillStyle = world.gateOpen ? PALETTE.gold : PALETTE.dim;
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(world.gateOpen ? 'GATE OPEN — FOLLOW THE LIGHT' : 'GATE SEALED', w / 2, 64);

    this.drawMinimap(ctx, w - 196, 14, 182, world);

    // Bottom-left: oil, hearts, stamina.
    this.panel(ctx, 14, h - 104, 252, 90);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('LANTERN OIL', 28, h - 80);
    const oilFrac = clamp(world.oil / 100, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, 28, h - 72, 164, 13, 6); ctx.fill();
    const oilGrad = ctx.createLinearGradient(28, 0, 192, 0);
    oilGrad.addColorStop(0, oilFrac < 0.25 ? '#ff7a5c' : '#f0a840');
    oilGrad.addColorStop(1, '#ffd98a');
    ctx.fillStyle = oilGrad;
    if (oilFrac > 0.01) { roundRect(ctx, 28, h - 72, 164 * oilFrac, 13, 6); ctx.fill(); }
    flame(ctx, 212, h - 63, 8, '#fff3c4', '#f07f2e');
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('STAMINA', 28, h - 42);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, 28, h - 34, 120, 9, 5); ctx.fill();
    ctx.fillStyle = PALETTE.teal;
    if (world.player.stamina > 0.01) {
      roundRect(ctx, 28, h - 34, 120 * world.player.stamina, 9, 5); ctx.fill();
    }
    // Hearts.
    for (let i = 0; i < world.difficulty.hearts; i++) {
      drawHeart(ctx, 176 + i * 26, h - 36, 10, i < world.hearts ? '#ff8fa3' : 'rgba(140,160,170,0.3)');
    }

    // Bottom-right: tools.
    this.panel(ctx, w - 266, h - 104, 252, 90);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`✦ Glow markers  ${world.markersLeft}`, w - 248, h - 74);
    const sonarReady = world.sonarCooldown <= 0;
    ctx.fillStyle = sonarReady ? PALETTE.teal : PALETTE.dim;
    ctx.fillText(
      sonarReady ? '◉ Sonar ready  (E)' : `◉ Sonar ${world.sonarCooldown.toFixed(1)}s`,
      w - 248, h - 48,
    );
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillText(ui.muted ? 'Sound off (N)' : 'Sound on (N)   Map (M)   Pause (P)', w - 248, h - 26);

    // Message toast.
    if (world.messageT > 0 && world.message) {
      const a = clamp(world.messageT / 0.6, 0, 1);
      ctx.font = `600 16.5px ${FONT}`;
      const tw = Math.min(w - 80, ctx.measureText(world.message).width + 44);
      ctx.globalAlpha = a;
      this.panel(ctx, w / 2 - tw / 2, h - 158, tw, 42, 0.92);
      ctx.fillStyle = PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(world.message, w / 2, h - 136);
      ctx.globalAlpha = 1;
      ctx.textBaseline = 'alphabetic';
    }
  }

  // The map that fills as you go: only explored cells are drawn.
  drawMapInto(ctx, x, y, size, world, { big = false } = {}) {
    const { cols, rows } = world.maze;
    const cell = Math.min(size / cols, size / rows);
    const ox = x + (size - cell * cols) / 2;
    const oy = y + (size - cell * rows) / 2;
    ctx.fillStyle = 'rgba(3, 18, 26, 0.92)';
    roundRect(ctx, x, y, size, size, 10); ctx.fill();
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!world.explored[world.maze.index(cx, cy)]) continue;
        ctx.fillStyle = (cx + cy) % 2 ? '#175263' : '#1a5c6e';
        ctx.fillRect(ox + cx * cell, oy + cy * cell, cell + 0.5, cell + 0.5);
      }
    }
    // Explored walls.
    ctx.strokeStyle = 'rgba(210, 240, 230, 0.85)';
    ctx.lineWidth = big ? 2 : 1.3;
    ctx.beginPath();
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!world.explored[world.maze.index(cx, cy)]) continue;
        const px = ox + cx * cell, py = oy + cy * cell;
        if (world.maze.hasWall(cx, cy, 0)) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        if (world.maze.hasWall(cx, cy, 3)) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
        if (cy === rows - 1 && world.maze.hasWall(cx, cy, 2)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        if (cx === cols - 1 && world.maze.hasWall(cx, cy, 1)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      }
    }
    ctx.stroke();
    const dot = (cx, cy, color, r) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, 6.29);
      ctx.fill();
    };
    for (const m of world.markers) {
      dot(Math.floor(m.x / TILE), Math.floor(m.y / TILE), '#ffd98a', big ? 3.4 : 2.4);
    }
    for (const s of world.shards) {
      if (!s.taken && world.explored[world.maze.index(s.x, s.y)]) {
        dot(s.x, s.y, '#ffe9b0', big ? 4.4 : 3.2);
      }
    }
    const gateKnown = world.explored[world.maze.index(world.gate.x, world.gate.y)] ||
      world.gateOpen || world.sonarT > 0;
    if (gateKnown) {
      const gx = ox + (world.gate.x + 0.5) * cell;
      const gy = oy + (world.gate.y + 0.5) * cell;
      // A tiny drawn arch, unmistakable at any map size.
      const aw = big ? 7 : 5, ah = big ? 10 : 7.5;
      ctx.strokeStyle = world.gateOpen ? '#ffd98a' : '#cfe8e2';
      ctx.lineWidth = big ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(gx - aw, gy + ah);
      ctx.lineTo(gx - aw, gy - ah * 0.2);
      ctx.quadraticCurveTo(gx, gy - ah * 1.5, gx + aw, gy - ah * 0.2);
      ctx.lineTo(gx + aw, gy + ah);
      ctx.stroke();
      ctx.fillStyle = world.gateOpen ? '#ffe9b0' : 'rgba(159,196,187,0.7)';
      ctx.beginPath(); ctx.arc(gx, gy + 1, big ? 2.6 : 1.9, 0, 6.29); ctx.fill();
      ctx.strokeStyle = world.gateOpen ? 'rgba(255,217,138,0.9)' : 'rgba(159,196,187,0.6)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(gx, gy, (big ? 10 : 7.5) + Math.sin(this.time * 4) * 1.4, 0, 6.29);
      ctx.stroke();
      ctx.textBaseline = 'alphabetic';
    }
    // Keeper, with a facing tick.
    const pcx = world.player.x / TILE, pcy = world.player.y / TILE;
    const px = ox + pcx * cell, py = oy + pcy * cell;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(px, py, big ? 5 : 3.8, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(world.player.facing) * (big ? 11 : 8),
               py + Math.sin(world.player.facing) * (big ? 11 : 8));
    ctx.stroke();
  }

  drawMinimap(ctx, x, y, size, world) {
    this.panel(ctx, x - 8, y - 8, size + 16, size + 40);
    this.drawMapInto(ctx, x, y, size, world);
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `700 11.5px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`EXPLORED MAP · ${Math.round(world.exploredFraction() * 100)}%`, x + size / 2, y + size + 22);
  }

  drawBigMap(ctx, w, h, world) {
    ctx.fillStyle = 'rgba(2, 12, 18, 0.72)';
    ctx.fillRect(0, 0, w, h);
    const size = Math.min(w, h) - 150;
    const x = w / 2 - size / 2, y = h / 2 - size / 2 - 16;
    this.panel(ctx, x - 18, y - 52, size + 36, size + 96, 0.96);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`Depth ${world.depth} — the way you have come`, w / 2, y - 20);
    this.drawMapInto(ctx, x, y, size, world, { big: true });
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `600 14.5px ${FONT}`;
    ctx.fillText('White dot: you · arch: the gate · gold dots: shards & markers · M to close', w / 2, y + size + 30);
  }

  drawJoystick(ctx, joy) {
    ctx.strokeStyle = 'rgba(210, 240, 230, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(joy.ox, joy.oy, 52, 0, 6.29); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 217, 138, 0.85)';
    ctx.beginPath();
    ctx.arc(joy.ox + joy.dx * 44, joy.oy + joy.dy * 44, 21, 0, 6.29);
    ctx.fill();
  }

  drawTitle(ctx, w, h, world, ui) {
    const cx = w / 2;
    const panelW = Math.min(680, w - 48);
    const panelH = Math.min(600, h - 40);
    const x = cx - panelW / 2, y = h / 2 - panelH / 2;
    this.panel(ctx, x, y, panelW, panelH, 0.9);
    // Lantern crest.
    flame(ctx, cx, y + 62, 17, '#fff3c4', '#f07f2e');
    ctx.strokeStyle = 'rgba(202, 161, 94, 0.9)';
    ctx.lineWidth = 2.4;
    roundRect(ctx, cx - 15, y + 38, 30, 42, 6); ctx.stroke();
    ctx.textAlign = 'center';
    const titleGrad = ctx.createLinearGradient(0, y + 92, 0, y + 150);
    titleGrad.addColorStop(0, '#fff3c4');
    titleGrad.addColorStop(1, '#f0a840');
    ctx.fillStyle = titleGrad;
    ctx.font = `900 ${panelW > 560 ? 58 : 42}px ${FONT}`;
    ctx.fillText('LANTERNDEEP', cx, y + 148);
    ctx.fillStyle = PALETTE.teal;
    ctx.font = `700 16px ${FONT}`;
    ctx.fillText('T H E   S U N K E N   M A Z E', cx, y + 176);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `500 16.5px ${FONT}`;
    wrapText(ctx,
      'Flooded ruins, one lantern, and a gate that only opens for sun shards. ' +
      'Read the maze, fill the map, dodge the gloom wisps — and mind your oil.',
      cx, y + 206, panelW - 90, 23);

    // Difficulty choice.
    const bw = (panelW - 90) / 3;
    DIFFICULTIES.forEach((d, i) => {
      this.button(ctx, `diff:${i}`, x + 36 + i * (bw + 9), y + 262, bw, 46, d.label, {
        selected: ui.difficulty === i, mouse: ui.mouse,
      });
    });
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `italic 600 13.5px ${FONT}`;
    ctx.fillText(DIFFICULTIES[ui.difficulty].note, cx, y + 330);

    this.button(ctx, 'start', cx - 150, y + 344, 300, 56, '▶  Begin the descent', {
      primary: true, mouse: ui.mouse,
    });

    // How to play, two columns.
    const lines = Input.helpLines();
    ctx.textAlign = 'left';
    lines.forEach(([key, what], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const lx = x + 48 + col * (panelW / 2 - 24);
      const ly = y + 438 + row * 27;
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `700 13.5px ${FONT}`;
      ctx.fillText(key, lx, ly);
      ctx.fillStyle = PALETTE.dim;
      ctx.font = `500 13.5px ${FONT}`;
      ctx.fillText(what, lx + 118, ly);
    });
    if (ui.best > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.dim;
      ctx.font = `600 13.5px ${FONT}`;
      ctx.fillText(`Best score so far: ${ui.best.toLocaleString('en-US')}`, cx, y + panelH - 16);
    }
  }

  drawPause(ctx, w, h, ui) {
    ctx.fillStyle = 'rgba(2, 12, 18, 0.66)';
    ctx.fillRect(0, 0, w, h);
    const pw = 420, ph = 430;
    const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
    this.panel(ctx, x, y, pw, ph, 0.96);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 36px ${FONT}`;
    ctx.fillText('PAUSED', w / 2, y + 58);
    ctx.fillStyle = PALETTE.dim;
    ctx.font = `500 15px ${FONT}`;
    ctx.fillText('The water waits. The wisps do not mind.', w / 2, y + 86);
    this.button(ctx, 'resume', w / 2 - 130, y + 112, 260, 50, 'Resume', { primary: true, mouse: ui.mouse });
    this.button(ctx, 'restart', w / 2 - 130, y + 174, 260, 46, 'Restart this depth', { mouse: ui.mouse });
    this.button(ctx, 'quit', w / 2 - 130, y + 232, 260, 46, 'Abandon the dive', { mouse: ui.mouse });
    ctx.textAlign = 'left';
    Input.helpLines().slice(0, 5).forEach(([key, what], i) => {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `700 13px ${FONT}`;
      ctx.fillText(key, x + 52, y + 318 + i * 24);
      ctx.fillStyle = PALETTE.dim;
      ctx.font = `500 13px ${FONT}`;
      ctx.fillText(what, x + 172, y + 318 + i * 24);
    });
  }

  drawClear(ctx, w, h, world, ui) {
    ctx.fillStyle = 'rgba(2, 12, 18, 0.55)';
    ctx.fillRect(0, 0, w, h);
    const s = world.clearStats;
    const pw = 520, ph = 500;
    const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
    this.panel(ctx, x, y, pw, ph, 0.96);
    flame(ctx, w / 2, y + 56, 14, '#fff3c4', '#f07f2e');
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 38px ${FONT}`;
    ctx.fillText(`DEPTH ${s.depth} CLEARED`, w / 2, y + 116);
    ctx.fillStyle = PALETTE.teal;
    ctx.font = `600 15.5px ${FONT}`;
    ctx.fillText('The gate sighs open. Below, another maze is already flooding.', w / 2, y + 144);
    const rows = [
      ['Time', formatTime(s.time)],
      ['Steps', `${s.steps}`],
      ['Map explored', `${Math.round(s.explored * 100)}%`],
      ['Speed bonus', `+${s.timeBonus}`],
      ['Oil remaining bonus', `+${s.oilBonus}`],
      ['Depth bonus', `+${s.depthBonus}`],
    ];
    rows.forEach(([label, value], i) => {
      const ry = y + 190 + i * 34;
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.dim;
      ctx.font = `600 16px ${FONT}`;
      ctx.fillText(label, x + 70, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `700 16px ${FONT}`;
      ctx.fillText(value, x + pw - 70, ry);
    });
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.beginPath();
    ctx.moveTo(x + 60, y + 398); ctx.lineTo(x + pw - 60, y + 398);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 21px ${FONT}`;
    ctx.fillText(`Score ${s.score.toLocaleString('en-US')}`, w / 2, y + 430);
    this.button(ctx, 'next', w / 2 - 150, y + ph - 58, 300, 46,
      `Descend to depth ${s.depth + 1} ▸`, { primary: true, mouse: ui.mouse });
  }

  drawOver(ctx, w, h, world, ui) {
    ctx.fillStyle = 'rgba(2, 8, 16, 0.72)';
    ctx.fillRect(0, 0, w, h);
    const pw = 520, ph = 460;
    const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
    this.panel(ctx, x, y, pw, ph, 0.96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c4a8ff';
    ctx.font = `900 40px ${FONT}`;
    ctx.fillText('THE DARK WINS', w / 2, y + 74);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `500 16.5px ${FONT}`;
    wrapText(ctx, world.overReason || 'The lantern went out.', w / 2, y + 110, pw - 90, 24);
    const rows = [
      ['Depth reached', `${world.depth}`],
      ['Total time', formatTime(world.totalTime)],
      ['Total steps', `${Math.floor(world.totalSteps)}`],
      ['Final score', world.score.toLocaleString('en-US')],
      ['Best score', Math.max(ui.best, world.score).toLocaleString('en-US')],
    ];
    rows.forEach(([label, value], i) => {
      const ry = y + 176 + i * 36;
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.dim;
      ctx.font = `600 16px ${FONT}`;
      ctx.fillText(label, x + 80, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `700 16px ${FONT}`;
      ctx.fillText(value, x + pw - 80, ry);
    });
    this.button(ctx, 'again', w / 2 - 150, y + ph - 118, 300, 50, '↻  Dive again', {
      primary: true, mouse: ui.mouse,
    });
    this.button(ctx, 'quit', w / 2 - 150, y + ph - 58, 300, 44, 'Back to the surface', { mouse: ui.mouse });
  }
}

export function drawHeart(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.85);
  ctx.bezierCurveTo(x - size * 1.25, y, x - size * 0.72, y - size * 1.05, x, y - size * 0.38);
  ctx.bezierCurveTo(x + size * 0.72, y - size * 1.05, x + size * 1.25, y, x, y + size * 0.85);
  ctx.fill();
}

export function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, cx, ly);
      line = word;
      ly += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, cx, ly);
  return ly;
}
