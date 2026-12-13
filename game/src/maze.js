// maze.js — maze generation with three different carvers, plus the graph
// helpers the game needs: distances, A* paths, dead ends and line of sight.
//
// A maze is a grid of cells. Each cell records which of its four walls
// stand. Directions are indexed 0=N, 1=E, 2=S, 3=W throughout the game.

export const DIRS = [
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
];
export const opposite = (d) => (d + 2) % 4;

export class Maze {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.walls = new Uint8Array(cols * rows).fill(0b1111);
  }

  index(x, y) { return y * this.cols + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows; }
  hasWall(x, y, d) { return (this.walls[this.index(x, y)] >> d) & 1; }

  carve(x, y, d) {
    const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
    if (!this.inside(nx, ny)) return;
    this.walls[this.index(x, y)] &= ~(1 << d);
    this.walls[this.index(nx, ny)] &= ~(1 << opposite(d));
  }

  seal(x, y, d) {
    const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
    if (!this.inside(nx, ny)) return;
    this.walls[this.index(x, y)] |= (1 << d);
    this.walls[this.index(nx, ny)] |= (1 << opposite(d));
  }

  openDirs(x, y) {
    const out = [];
    for (let d = 0; d < 4; d++) if (!this.hasWall(x, y, d)) out.push(d);
    return out;
  }

  degree(x, y) { return this.openDirs(x, y).length; }

  neighbours(x, y) {
    return this.openDirs(x, y).map((d) => ({ x: x + DIRS[d].dx, y: y + DIRS[d].dy, dir: d }));
  }
}

// --- Carver 1: recursive backtracker. Long winding rivers of corridor,
// few branches: the classic "one true path" feel for early depths.
function carveBacktracker(maze, rng) {
  const seen = new Uint8Array(maze.cols * maze.rows);
  const stack = [{ x: 0, y: 0 }];
  seen[0] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (let d = 0; d < 4; d++) {
      const nx = cur.x + DIRS[d].dx, ny = cur.y + DIRS[d].dy;
      if (maze.inside(nx, ny) && !seen[maze.index(nx, ny)]) options.push(d);
    }
    if (!options.length) { stack.pop(); continue; }
    // A slight straight-ahead bias makes grander halls and crueller detours.
    const d = rng.pick(options);
    const nx = cur.x + DIRS[d].dx, ny = cur.y + DIRS[d].dy;
    maze.carve(cur.x, cur.y, d);
    seen[maze.index(nx, ny)] = 1;
    stack.push({ x: nx, y: ny });
  }
}

// --- Carver 2: randomized Prim. Many short branches and bushy junctions;
// the maze feels like a drowned city grid rather than a river.
function carvePrim(maze, rng) {
  const inMaze = new Uint8Array(maze.cols * maze.rows);
  const frontier = [];
  const addFrontier = (x, y) => {
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
      if (maze.inside(nx, ny) && !inMaze[maze.index(nx, ny)]) {
        frontier.push({ x: nx, y: ny, from: opposite(d) });
      }
    }
  };
  const sx = rng.int(0, maze.cols - 1), sy = rng.int(0, maze.rows - 1);
  inMaze[maze.index(sx, sy)] = 1;
  addFrontier(sx, sy);
  while (frontier.length) {
    const i = Math.floor(rng.next() * frontier.length);
    const cell = frontier.splice(i, 1)[0];
    if (inMaze[maze.index(cell.x, cell.y)]) continue;
    maze.carve(cell.x, cell.y, cell.from);
    inMaze[maze.index(cell.x, cell.y)] = 1;
    addFrontier(cell.x, cell.y);
  }
}

// --- Carver 3: Wilson's algorithm (loop-erased random walks). Uniformly
// random spanning tree: no texture bias at all, the hardest to read.
function carveWilson(maze, rng) {
  const total = maze.cols * maze.rows;
  const settled = new Uint8Array(total);
  settled[maze.index(rng.int(0, maze.cols - 1), rng.int(0, maze.rows - 1))] = 1;
  let remaining = total - 1;
  const walk = new Map(); // index -> direction taken from that cell
  while (remaining > 0) {
    let x = 0, y = 0;
    do {
      x = rng.int(0, maze.cols - 1);
      y = rng.int(0, maze.rows - 1);
    } while (settled[maze.index(x, y)]);
    walk.clear();
    let cx = x, cy = y;
    while (!settled[maze.index(cx, cy)]) {
      const d = rng.int(0, 3);
      const nx = cx + DIRS[d].dx, ny = cy + DIRS[d].dy;
      if (!maze.inside(nx, ny)) continue;
      walk.set(maze.index(cx, cy), d);
      cx = nx; cy = ny;
    }
    cx = x; cy = y;
    while (!settled[maze.index(cx, cy)]) {
      const d = walk.get(maze.index(cx, cy));
      maze.carve(cx, cy, d);
      settled[maze.index(cx, cy)] = 1;
      remaining--;
      cx += DIRS[d].dx; cy += DIRS[d].dy;
    }
  }
}

export const CARVERS = [
  { id: 'backtracker', label: 'River halls', carve: carveBacktracker },
  { id: 'prim', label: 'Drowned grid', carve: carvePrim },
  { id: 'wilson', label: 'True dark', carve: carveWilson },
];

// Braiding knocks out some dead-end walls, creating loops. Loops change
// route planning completely: a wisp behind you is no longer a death trap.
export function braid(maze, rng, amount) {
  let removed = 0;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (maze.degree(x, y) !== 1 || !rng.chance(amount)) continue;
      const closed = [];
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
        if (maze.hasWall(x, y, d) && maze.inside(nx, ny)) closed.push(d);
      }
      if (closed.length) {
        maze.carve(x, y, rng.pick(closed));
        removed++;
      }
    }
  }
  return removed;
}

// Breadth-first distances from one cell to every other cell.
export function distanceField(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[maze.index(sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist[maze.index(cur.x, cur.y)];
    for (const n of maze.neighbours(cur.x, cur.y)) {
      if (dist[maze.index(n.x, n.y)] === -1) {
        dist[maze.index(n.x, n.y)] = d0 + 1;
        queue.push(n);
      }
    }
  }
  return dist;
}

// The cell farthest (by corridor) from a start: where the gate belongs.
export function farthestCell(maze, sx, sy) {
  const dist = distanceField(maze, sx, sy);
  let best = { x: sx, y: sy, dist: 0 };
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = dist[maze.index(x, y)];
      if (d > best.dist) best = { x, y, dist: d };
    }
  }
  return best;
}

export function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (maze.degree(x, y) === 1) out.push({ x, y });
    }
  }
  return out;
}

// A* over the cell graph; used by click-to-move and by hunting wisps.
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const key = (x, y) => y * maze.cols + x;
  const open = [{ x: sx, y: sy, g: 0, f: Math.abs(tx - sx) + Math.abs(ty - sy) }];
  const cameFrom = new Map();
  const gScore = new Map([[key(sx, sy), 0]]);
  const closed = new Set();
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = key(cur.x, cur.y);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (cur.x === tx && cur.y === ty) {
      const path = [{ x: tx, y: ty }];
      let k = ck;
      while (cameFrom.has(k)) {
        k = cameFrom.get(k);
        path.push({ x: k % maze.cols, y: Math.floor(k / maze.cols) });
      }
      return path.reverse();
    }
    for (const n of maze.neighbours(cur.x, cur.y)) {
      const nk = key(n.x, n.y);
      const g = cur.g + 1;
      if (g < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g);
        cameFrom.set(nk, ck);
        open.push({ x: n.x, y: n.y, g, f: g + Math.abs(tx - n.x) + Math.abs(ty - n.y) });
      }
    }
  }
  return null;
}

// Can a wisp in cell A see the keeper in cell B? Straight corridor sight
// plus a short radius through open junctions.
export function hasLineOfSight(maze, ax, ay, bx, by) {
  if (ax === bx) {
    const step = by > ay ? 1 : -1;
    const dir = step > 0 ? 2 : 0;
    for (let y = ay; y !== by; y += step) if (maze.hasWall(ax, y, dir)) return false;
    return true;
  }
  if (ay === by) {
    const step = bx > ax ? 1 : -1;
    const dir = step > 0 ? 1 : 3;
    for (let x = ax; x !== bx; x += step) if (maze.hasWall(x, ay, dir)) return false;
    return true;
  }
  return false;
}

// Every wall segment of the maze as {x1,y1,x2,y2} in cell units, deduplicated
// by only emitting north and west walls plus the outer south/east rim.
export function wallSegments(maze) {
  const segs = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (maze.hasWall(x, y, 0)) segs.push({ x1: x, y1: y, x2: x + 1, y2: y, horiz: true });
      if (maze.hasWall(x, y, 3)) segs.push({ x1: x, y1: y, x2: x, y2: y + 1, horiz: false });
      if (y === maze.rows - 1 && maze.hasWall(x, y, 2)) {
        segs.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1, horiz: true });
      }
      if (x === maze.cols - 1 && maze.hasWall(x, y, 1)) {
        segs.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1, horiz: false });
      }
    }
  }
  return segs;
}
