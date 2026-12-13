// main.js — boot, the frame loop, screen state, and translating clicks and
// keys into world orders. Screenshot scenes (?shot=play|title|map|clear)
// stage the real game deterministically so screenshots are honest renders.

import { World, TILE, toCell, cellCenter } from './world.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { findPath } from './maze.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261212;
const shot = params.get('shot');

const renderer = new Renderer(canvas);
const hud = new Hud();
const input = new Input(canvas);
const sound = new SoundBank();

const ui = {
  screen: 'title', // title | play | pause
  difficulty: 1,
  muted: false,
  mapOpen: false,
  best: loadBest(),
  mouse: input.mouse,
  joy: input.joy,
};

let world = new World({ seed, difficulty: ui.difficulty });
world.state = 'title';
stageBackdrop();
renderer.updateCamera(world, 0, true);

input.onGesture = () => sound.unlock();
window.addEventListener('resize', () => renderer.resize());

function loadBest() {
  try { return Number(localStorage.getItem('lanterndeep-best')) || 0; }
  catch { return 0; }
}
function saveBest() {
  if (world.score > ui.best) {
    ui.best = world.score;
    try { localStorage.setItem('lanterndeep-best', String(ui.best)); } catch { /* private mode */ }
  }
}

function startRun() {
  world = new World({ seed: seed + Math.floor(Math.random() * 997), difficulty: ui.difficulty });
  world.state = 'play';
  ui.screen = 'play';
  ui.mapOpen = false;
  renderer.updateCamera(world, 0, true);
  sound.unlock();
  sound.gateOpen();
  announce('Descent begun. Gather the sun shards.');
}

function stageBackdrop() {
  // Title backdrop: the keeper mid-maze, lantern lit, wisps drifting.
  const cx = Math.floor(world.maze.cols / 2);
  const cy = Math.floor(world.maze.rows / 2);
  world.player.x = cellCenter(cx);
  world.player.y = cellCenter(cy);
  world.revealAround(cx, cy, 7);
  world.message = '';
  world.messageT = 0;
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function handleButton(id) {
  sound.unlock();
  sound.uiClick();
  if (id.startsWith('diff:')) {
    ui.difficulty = Number(id.slice(5));
    world = new World({ seed, difficulty: ui.difficulty });
    world.state = 'title';
    stageBackdrop();
    renderer.updateCamera(world, 0, true);
  } else if (id === 'start' || id === 'again') startRun();
  else if (id === 'resume') ui.screen = 'play';
  else if (id === 'restart') {
    world.newLevel(world.depth);
    world.state = 'play';
    ui.screen = 'play';
    renderer.updateCamera(world, 0, true);
  } else if (id === 'next') {
    world.nextDepth();
    ui.screen = 'play';
    renderer.updateCamera(world, 0, true);
    sound.gateOpen();
  } else if (id === 'quit') {
    saveBest();
    world = new World({ seed, difficulty: ui.difficulty });
    world.state = 'title';
    ui.screen = 'title';
    ui.mapOpen = false;
    stageBackdrop();
    renderer.updateCamera(world, 0, true);
  }
}

function handleClicks() {
  for (const click of input.takeClicks()) {
    const buttonId = hud.hitButton(click.x, click.y);
    if (buttonId) { handleButton(buttonId); continue; }
    if (ui.screen !== 'play' || world.state !== 'play') continue;
    if (ui.mapOpen) { ui.mapOpen = false; continue; }
    if (click.button === 2) { world.sonar(); continue; }
    const target = renderer.screenToWorld(click.x, click.y);
    const cellX = toCell(target.x), cellY = toCell(target.y);
    if (!world.orderMoveTo(cellX, cellY)) {
      // Clicking a wall still pings the sonar toward it: never a dead click.
      world.sonar();
    }
  }
}

function handleKeys() {
  if (input.wasPressed('n')) {
    ui.muted = !ui.muted;
    sound.setMuted(ui.muted);
  }
  if (ui.screen === 'title') {
    if (input.wasPressed('1')) handleButton('diff:0');
    if (input.wasPressed('2')) handleButton('diff:1');
    if (input.wasPressed('3')) handleButton('diff:2');
    if (input.wasPressed('enter', ' ')) startRun();
    return;
  }
  if (world.state === 'clear') {
    if (input.wasPressed('enter', ' ')) handleButton('next');
    return;
  }
  if (world.state === 'over') {
    if (input.wasPressed('enter', ' ')) startRun();
    return;
  }
  if (input.wasPressed('p', 'escape')) {
    ui.screen = ui.screen === 'pause' ? 'play' : 'pause';
    sound.uiClick();
    return;
  }
  if (ui.screen === 'pause') return;
  if (input.wasPressed('m')) { ui.mapOpen = !ui.mapOpen; sound.uiClick(); }
  if (input.wasPressed('e')) world.sonar();
  if (input.wasPressed(' ')) world.dropMarker();
  if (input.wasPressed('r')) handleButton('restart');
}

const SOUND_FOR = {
  step: () => sound.step(),
  dash: () => sound.dash(),
  bump: () => sound.bump(),
  shard: (i) => sound.shard(i),
  oil: () => sound.oil(),
  marker: () => sound.marker(),
  sonar: () => sound.sonar(),
  wispNear: () => sound.wispNear(),
  caught: () => sound.caught(),
  gateLocked: () => sound.gateLocked(),
  gateOpen: () => sound.gateOpen(),
  levelClear: () => sound.levelClear(),
  gameOver: () => sound.gameOver(),
  path: () => sound.uiHover(),
};

let lastMessage = '';
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleClicks();
  handleKeys();
  const playing = !shot && ui.screen === 'play' && world.state === 'play' && !ui.mapOpen;
  if (playing) world.update(dt, input);
  else world.updateParticles(dt);
  for (const event of world.events) {
    const play = SOUND_FOR[event.name];
    if (play) play(event.data);
    if (event.name === 'levelClear' || event.name === 'gameOver') saveBest();
  }
  world.events.length = 0;
  if (world.message !== lastMessage) {
    lastMessage = world.message;
    if (world.message) announce(world.message);
  }
  renderer.updateCamera(world, dt);
  renderer.draw(world, dt);
  renderer.drawGateBearing(world);
  hud.draw(renderer.ctx, renderer.w, renderer.h, world, ui, dt);
  input.endFrame();
}
requestAnimationFrame(frame);

// --- Screenshot staging ---------------------------------------------------
// ?shot=play|title|map|clear builds a real mid-game state from the seeded
// maze so screenshots are honest renders of the game's own code.

function revealAlongPath(path, upto, radius) {
  for (let i = 0; i < Math.min(upto, path.length); i++) {
    world.revealAround(path[i].x, path[i].y, radius);
  }
}

function stageShot(name) {
  if (name === 'title') return;
  if (name === 'play') {
    world = new World({ seed, difficulty: 1 });
    world.newLevel(2);
    world.state = 'play';
    ui.screen = 'play';
    const route = findPath(world.maze, world.start.x, world.start.y, world.gate.x, world.gate.y);
    // Stage the keeper near the middle of the frame, mid-route.
    let at = Math.floor(route.length * 0.52);
    let bestScore = Infinity;
    route.forEach((cell, i) => {
      const score = Math.hypot(cell.x - world.maze.cols / 2, cell.y - world.maze.rows / 2) +
        Math.abs(i / route.length - 0.52) * 6;
      if (score < bestScore) { bestScore = score; at = i; }
    });
    const cell = route[at];
    world.player.x = cellCenter(cell.x);
    world.player.y = cellCenter(cell.y);
    world.player.facing = -0.5;
    revealAlongPath(route, at + 3, 2.4);
    world.revealAround(cell.x, cell.y, 4.2);
    for (let i = 0; i < 2; i++) { world.shards[i].taken = true; }
    world.shardsGot = 2;
    world.score = 540;
    world.levelTime = 83.4;
    world.levelSteps = 47;
    world.oil = 68;
    world.markersLeft = 6;
    world.markers.push(
      { x: cellCenter(route[Math.max(0, at - 6)].x), y: cellCenter(route[Math.max(0, at - 6)].y), phase: 1 },
      { x: cellCenter(route[Math.max(0, at - 13)].x), y: cellCenter(route[Math.max(0, at - 13)].y), phase: 3 },
    );
    const ahead = route[Math.min(route.length - 1, at + 4)];
    if (world.wisps[0]) {
      world.wisps[0].x = cellCenter(ahead.x);
      world.wisps[0].y = cellCenter(ahead.y);
      world.wisps[0].state = 'hunt';
      world.wisps[0].alert = 1;
    }
    const nextShard = world.shards[2];
    world.orderMoveTo(nextShard.x, nextShard.y);
    world.sonarT = 1.9;
    world.ripples.push({ x: world.player.x, y: world.player.y, r: TILE * 3.4, max: TILE * 6.5, t: 0.35, sonar: true });
    world.say('Sun shard 2 of 3. One more, then the gate.', 30);
    renderer.updateCamera(world, 0, true);
  } else if (name === 'map') {
    world = new World({ seed, difficulty: 1 });
    world.newLevel(3);
    world.state = 'play';
    ui.screen = 'play';
    ui.mapOpen = true;
    for (const shard of world.shards) {
      const path = findPath(world.maze, world.start.x, world.start.y, shard.x, shard.y);
      revealAlongPath(path, path.length, 1.7);
    }
    const gatePath = findPath(world.maze, world.start.x, world.start.y, world.gate.x, world.gate.y);
    revealAlongPath(gatePath, Math.floor(gatePath.length * 0.8), 1.7);
    const cell = gatePath[Math.floor(gatePath.length * 0.55)];
    world.player.x = cellCenter(cell.x);
    world.player.y = cellCenter(cell.y);
    world.shards[0].taken = true;
    world.shardsGot = 1;
    world.score = 1250;
    world.levelTime = 141.2;
    world.levelSteps = 96;
    world.oil = 54;
    world.message = '';
    world.messageT = 0;
    renderer.updateCamera(world, 0, true);
  } else if (name === 'clear') {
    world = new World({ seed, difficulty: 1 });
    world.newLevel(2);
    const route = findPath(world.maze, world.start.x, world.start.y, world.gate.x, world.gate.y);
    revealAlongPath(route, route.length, 2.6);
    for (const shard of world.shards) shard.taken = true;
    world.shardsGot = world.shards.length;
    world.gateOpen = true;
    world.player.x = cellCenter(world.gate.x);
    world.player.y = cellCenter(world.gate.y) + 18;
    world.levelTime = 118.6;
    world.levelSteps = 74;
    world.oil = 61;
    world.score = 2380;
    world.clearStats = {
      depth: 2, time: 118.6, steps: 74, explored: world.exploredFraction(),
      timeBonus: 544, oilBonus: 244, depthBonus: 1000, gained: 1788, score: 2380,
    };
    world.state = 'clear';
    ui.screen = 'play';
    world.message = '';
    world.messageT = 0;
    world.burst(cellCenter(world.gate.x), cellCenter(world.gate.y), 46, '#ffe9b0', 200, 1.4);
    renderer.updateCamera(world, 0, true);
  }
}

if (shot) stageShot(shot);
