// Part 2 demo logic: faithful JS ports of backend/app/simulation/astar.py, q_learning.py and the
// routing rule in simulator.py `_decide`. Pure functions, no React.

// Same action order as the notebook and the backend: up, down, left, right.
export const DELTAS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
export const BLOCKED = new Set(['rack', 'void']);
export const REVISIT_LIMIT = 2;
export const DEFAULT_HP = { alpha: 0.1, gamma: 0.95, epsilon: 0.3, stepReward: -1, goalReward: 10, maxSteps: 200 };

export function makeLayout({ width, height, cells, destinations = [] }) {
  const driveable = (x, y) => x >= 0 && y >= 0 && x < width && y < height && !BLOCKED.has(cells[y][x]);
  const neighbors = (x, y) => DELTAS.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => driveable(nx, ny));
  return { width, height, cells, destinations, driveable, neighbors, index: (x, y) => y * width + x };
}

export const manhattan = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

// Python heap of (f, g, (x, y)) tuples: compare lexicographically.
const less = (a, b) => (a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] !== b[2] ? a[2] < b[2] : a[3] < b[3]);
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(v) {
    const a = this.a; a.push(v);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!less(a[i], a[p])) break; [a[i], a[p]] = [a[p], a[i]]; i = p; }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1; const r = l + 1; let m = i;
        if (l < a.length && less(a[l], a[m])) m = l;
        if (r < a.length && less(a[r], a[m])) m = r;
        if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m;
      }
    }
    return top;
  }
}

// A* exactly as astar.find_path, recording each expansion so the demo can replay it.
// steps[i] = { cell, g, f, pushes: [{ cell, g, f }] }; path is null when unreachable.
export function astarTrace(layout, start, goal, blocked = new Set()) {
  const key = (x, y) => layout.index(x, y);
  if (same(start, goal)) return { steps: [{ cell: start, g: 0, f: 0, pushes: [] }], path: [start] };
  if (!layout.driveable(goal[0], goal[1]) || blocked.has(key(goal[0], goal[1]))) return { steps: [], path: null };
  const cameFrom = new Map([[key(...start), null]]);
  const gScore = new Map([[key(...start), 0]]);
  const heap = new Heap();
  heap.push([manhattan(start, goal), 0, start[0], start[1]]);
  const steps = [];
  let found = false;
  while (heap.size) {
    const [f, g, x, y] = heap.pop();
    if (g > gScore.get(key(x, y))) continue; // lazy deletion: a stale heap entry
    const step = { cell: [x, y], g, f, pushes: [] };
    steps.push(step);
    if (x === goal[0] && y === goal[1]) { found = true; break; }
    for (const [nx, ny] of layout.neighbors(x, y)) {
      if (blocked.has(key(nx, ny))) continue;
      if (g + 1 < (gScore.get(key(nx, ny)) ?? Infinity)) {
        gScore.set(key(nx, ny), g + 1);
        cameFrom.set(key(nx, ny), [x, y]);
        const nf = g + 1 + manhattan([nx, ny], goal);
        heap.push([nf, g + 1, nx, ny]);
        step.pushes.push({ cell: [nx, ny], g: g + 1, f: nf });
      }
    }
  }
  if (!found) return { steps, path: null };
  const path = [];
  for (let c = goal; c; c = cameFrom.get(key(...c))) path.push(c);
  return { steps, path: path.reverse() };
}

export const findPath = (layout, start, goal, blocked) => astarTrace(layout, start, goal, blocked).path;

// Breadth-first wave from start until the goal is dequeued (the same expansion rule as
// astar.distance_map, run from the robot outwards). steps[i] = { cell, g, pushes }.
export function bfsTrace(layout, start, goal) {
  const key = (x, y) => layout.index(x, y);
  const dist = new Map([[key(...start), 0]]);
  const parent = new Map([[key(...start), null]]);
  const queue = [start];
  const steps = [];
  let found = false;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    const g = dist.get(key(x, y));
    const step = { cell: [x, y], g, f: g, pushes: [] };
    steps.push(step);
    if (x === goal[0] && y === goal[1]) { found = true; break; }
    for (const [nx, ny] of layout.neighbors(x, y)) {
      if (dist.has(key(nx, ny))) continue;
      dist.set(key(nx, ny), g + 1);
      parent.set(key(nx, ny), [x, y]);
      queue.push([nx, ny]);
      step.pushes.push({ cell: [nx, ny], g: g + 1, f: g + 1 });
    }
  }
  if (!found) return { steps, path: null };
  const path = [];
  for (let c = goal; c; c = parent.get(key(...c))) path.push(c);
  return { steps, path: path.reverse() };
}

// Per-cell view of a trace after `upto` expansions: status 1 = open (frontier), 2 = closed.
export function traceState(layout, trace, upto) {
  const n = layout.width * layout.height;
  const status = new Uint8Array(n);
  const g = new Float64Array(n);
  const f = new Float64Array(n);
  const k = Math.min(upto, trace.steps.length);
  for (let i = 0; i < k; i++) {
    const s = trace.steps[i];
    const ci = layout.index(...s.cell);
    status[ci] = 2; g[ci] = s.g; f[ci] = s.f;
    for (const p of s.pushes) {
      const pi = layout.index(...p.cell);
      if (status[pi] !== 2) { status[pi] = 1; g[pi] = p.g; f[pi] = p.f; }
    }
  }
  let open = 0; let closed = 0;
  for (let i = 0; i < n; i++) { if (status[i] === 1) open++; else if (status[i] === 2) closed++; }
  return { status, g, f, open, closed, done: k >= trace.steps.length };
}

// ---------------------------------------------------------------- Q-learning

// Small seeded PRNG so a demo run is repeatable.
export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// q_learning.q_update: table is rows of 4 (array of arrays or a flat Float64Array with stride 4).
export function qUpdate(table, s, a, reward, sNext, finished, alpha, gamma) {
  const flat = !Array.isArray(table);
  const get = (st, ac) => (flat ? table[st * 4 + ac] : table[st][ac]);
  const maxNext = Math.max(get(sNext, 0), get(sNext, 1), get(sNext, 2), get(sNext, 3));
  const target = finished ? reward : reward + gamma * maxNext;
  const v = get(s, a) + alpha * (target - get(s, a));
  if (flat) table[s * 4 + a] = v; else table[s][a] = v;
  return v;
}

// q_learning._transitions: trans[s*4+a] = next state; walls and racks bounce the robot back.
export function transitions(layout) {
  const { width, height } = layout;
  const t = new Int32Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    DELTAS.forEach(([dx, dy], a) => {
      t[(y * width + x) * 4 + a] = layout.driveable(x + dx, y + dy) ? (y + dy) * width + x + dx : y * width + x;
    });
  }
  return t;
}

// q_learning.train_destination, but resumable: run(n) plays n more episodes from random starts.
export function createTrainer(layout, dest, hp = DEFAULT_HP, seed = 7) {
  const n = layout.width * layout.height;
  const q = new Float64Array(n * 4);
  const trans = transitions(layout);
  const goal = layout.index(...dest);
  const starts = [];
  for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
    if (layout.driveable(x, y) && !(x === dest[0] && y === dest[1])) starts.push(y * layout.width + x);
  }
  const rng = mulberry32(seed);
  const trainer = { q, dest, hp: { ...hp }, episode: 0, steps: [], rewards: [], lastStart: null, updates: 0 };
  trainer.setHp = (patch) => { Object.assign(trainer.hp, patch); };
  trainer.run = (episodes) => {
    const { alpha, gamma, epsilon, stepReward, goalReward, maxSteps } = trainer.hp;
    for (let e = 0; e < episodes; e++) {
      let s = starts[Math.floor(rng() * starts.length)];
      trainer.lastStart = s;
      let total = 0; let k;
      for (k = 1; k <= maxSteps; k++) {
        let a;
        if (rng() < epsilon) a = Math.floor(rng() * 4);
        else {
          const b = s * 4;
          const best = Math.max(q[b], q[b + 1], q[b + 2], q[b + 3]);
          const ties = [0, 1, 2, 3].filter((i) => q[b + i] === best);
          a = ties[Math.floor(rng() * ties.length)];
        }
        const s2 = trans[s * 4 + a];
        const finished = s2 === goal;
        const r = finished ? goalReward : stepReward;
        qUpdate(q, s, a, r, s2, finished, alpha, gamma);
        total += r; s = s2;
        if (finished) break;
      }
      trainer.steps.push(Math.min(k, maxSteps));
      trainer.rewards.push(total);
      trainer.episode++;
      trainer.updates += Math.min(k, maxSteps);
    }
  };
  return trainer;
}

// A table as rows of 4 numbers, whatever its storage (flat Float64Array from the trainer, rows from the API).
export function tableRow(table, s) {
  if (!table) return null;
  if (Array.isArray(table)) return table[s];
  return [table[s * 4], table[s * 4 + 1], table[s * 4 + 2], table[s * 4 + 3]];
}

// q_learning.greedy_action == np.argmax: the first index of the maximum.
export function greedyAction(row) {
  let a = 0;
  for (let i = 1; i < 4; i++) if (row[i] > row[a]) a = i;
  return a;
}

// Runner-up gap: best Q minus the second-best (sorted(row)[-2]).
export function margin(row) {
  const sorted = [...row].sort((p, q) => p - q);
  return row[greedyAction(row)] - sorted[2];
}

// simulator._decide for one robot: returns { source: 'q' | 'astar', action, reason }.
// ctx = { layout, mode, table, dest, margin, visitCounts, fallbackLeg, checkLoops }
export function decide(ctx, pos) {
  const { layout, mode, table, dest, fallbackLeg, visitCounts, checkLoops = true } = ctx;
  const isDest = layout.destinations.some((d) => same(d, dest));
  if (mode === 'astar' || !isDest || fallbackLeg) return { source: 'astar', action: null, reason: null };
  if (!table) return { source: 'astar', action: null, reason: mode === 'q_only' ? 'untrained' : null };
  const row = tableRow(table, layout.index(...pos));
  const a = greedyAction(row);
  const nx = pos[0] + DELTAS[a][0]; const ny = pos[1] + DELTAS[a][1];
  const valid = layout.driveable(nx, ny);
  if (mode === 'hybrid') {
    const confident = margin(row) >= ctx.margin;
    return valid && confident ? { source: 'q', action: a, reason: null } : { source: 'astar', action: null, reason: null };
  }
  if (!valid) return { source: 'astar', action: null, reason: 'wall' };
  if (checkLoops && (visitCounts?.get(layout.index(nx, ny)) ?? 0) >= REVISIT_LIMIT) {
    return { source: 'astar', action: null, reason: 'loop' };
  }
  return { source: 'q', action: a, reason: null };
}

// One robot's whole trip, step by step through _route/_decide/_astar_step (no other robots).
// Returns { moves: [{ cell, source }], fallback: { reason, at } | null, arrived }.
export function planTrip({ layout, mode, table, start, dest, margin: m = 0.5, maxSteps = 400 }) {
  const visitCounts = new Map();
  let fallbackLeg = false;
  let fallback = null;
  let path = [];
  let pos = start;
  const moves = [];
  while (!same(pos, dest) && moves.length < maxSteps) {
    const d = decide({ layout, mode, table, dest, margin: m, visitCounts, fallbackLeg }, pos);
    if (d.reason) { fallbackLeg = true; fallback = { reason: d.reason, at: pos }; }
    let nxt;
    if (d.source === 'astar') {
      if (!(path.length > 1 && same(path[0], pos) && same(path[path.length - 1], dest))) path = findPath(layout, pos, dest) || [];
      if (path.length < 2) break;
      nxt = path[1];
      path = path.slice(1);
    } else {
      nxt = [pos[0] + DELTAS[d.action][0], pos[1] + DELTAS[d.action][1]];
      path = path.length > 1 && same(path[1], nxt) ? path.slice(1) : [];
    }
    moves.push({ cell: nxt, source: d.source });
    const k = layout.index(...nxt);
    visitCounts.set(k, (visitCounts.get(k) ?? 0) + 1);
    pos = nxt;
  }
  return { moves, fallback, arrived: same(pos, dest) };
}

// Hybrid "who decides here" map: per driveable cell, 'q' | 'astar' | null (blocked / the goal).
export function hybridMap(layout, table, dest, m) {
  const out = new Array(layout.width * layout.height).fill(null);
  let q = 0; let total = 0;
  for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
    if (!layout.driveable(x, y) || (x === dest[0] && y === dest[1])) continue;
    const d = decide({ layout, mode: 'hybrid', table, dest, margin: m }, [x, y]);
    out[layout.index(x, y)] = d.source;
    total++; if (d.source === 'q') q++;
  }
  return { cells: out, q, total };
}

// Nearest destination to a clicked cell (goals snap to destinations).
export function snapToDestination(layout, cell) {
  let best = null; let bestD = Infinity;
  for (const d of layout.destinations) {
    const dd = manhattan(d, cell);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best;
}

// Moving average squeezed into at most `points` buckets, for the sparkline.
export function bucketed(values, points = 120) {
  if (values.length <= points) return values.slice();
  const out = [];
  const size = values.length / points;
  for (let i = 0; i < points; i++) {
    const lo = Math.floor(i * size); const hi = Math.max(lo + 1, Math.floor((i + 1) * size));
    let sum = 0; for (let j = lo; j < hi; j++) sum += values[j];
    out.push(sum / (hi - lo));
  }
  return out;
}
