// A faithful JS port of the RoboWare move arbiter and the wait / patience / detour logic.
// Sources: backend/app/simulation/collisions.py (resolve_moves), simulator.py (_priority, _patience,
// _plan, _detour, _move, step) and astar.py (find_path). Same tie-breaks: priority tuples compare
// element by element (false < true), A* pops the smallest (f, g, x, y), DELTAS order is up, down, left, right.

export const MAX_WAIT = 3;
export const CRITICAL_BATTERY = 10;
export const LOW_BATTERY = 20;
export const DISPATCH_MIN_BATTERY = 35;
export const DELTAS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

export const cellKey = (c) => `${c[0]},${c[1]}`;
export const sameCell = (a, b) => a != null && b != null && a[0] === b[0] && a[1] === b[1];
export const manhattan = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

// Python tuple ordering: compare element by element; booleans compare as numbers (False < True).
export function compareTuples(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const x = typeof a[i] === 'boolean' ? Number(a[i]) : a[i];
    const y = typeof b[i] === 'boolean' ? Number(b[i]) : b[i];
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return a.length - b.length;
}

// A grid from rows of text: '#' is a wall, anything else is floor.
export function makeLayout(rows) {
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const driveable = (c) => c[0] >= 0 && c[1] >= 0 && c[0] < width && c[1] < height && (rows[c[1]][c[0]] ?? '#') !== '#';
  const neighbors = (c) => DELTAS.map(([dx, dy]) => [c[0] + dx, c[1] + dy]).filter(driveable);
  return { rows, width, height, driveable, neighbors };
}

// astar.find_path: shortest 4-connected path (start and goal included) or null. `blocked` is a Set of cell keys.
export function findPath(layout, start, goal, blocked = new Set()) {
  if (sameCell(start, goal)) return [start];
  if (!layout.driveable(goal) || blocked.has(cellKey(goal))) return null;
  const cameFrom = new Map([[cellKey(start), null]]);
  const gScore = new Map([[cellKey(start), 0]]);
  const heap = [[manhattan(start, goal), 0, start[0], start[1]]];
  let found = false;
  while (heap.length) {
    let best = 0;
    for (let i = 1; i < heap.length; i += 1) if (compareTuples(heap[i], heap[best]) < 0) best = i;
    const [, g, x, y] = heap.splice(best, 1)[0];
    const current = [x, y];
    if (sameCell(current, goal)) { found = true; break; }
    if (g > gScore.get(cellKey(current))) continue;
    for (const n of layout.neighbors(current)) {
      const k = cellKey(n);
      if (blocked.has(k)) continue;
      if (g + 1 < (gScore.get(k) ?? Infinity)) {
        gScore.set(k, g + 1);
        cameFrom.set(k, current);
        heap.push([g + 1 + manhattan(n, goal), g + 1, n[0], n[1]]);
      }
    }
  }
  if (!found) return null;
  const path = [];
  let cell = goal;
  while (cell) {
    path.push(cell);
    cell = cameFrom.get(cellKey(cell));
  }
  return path.reverse();
}

// collisions.resolve_moves. positions / intents: {id: [x, y]} (intents only for robots that want to move);
// priority: {id: tuple}, smaller wins. Returns the same moves and yielded set as the Python, plus, for the
// demo only, why each refused robot was refused and in which fixpoint round.
export function resolveMoves(positions, intents, priority) {
  const occupant = new Map(Object.entries(positions).map(([rid, pos]) => [cellKey(pos), rid]));
  const claimed = new Set();
  const moves = new Map();
  const yielded = new Set();
  const reasons = {};
  const order = Object.keys(intents).sort((a, b) => compareTuples(priority[a], priority[b]));
  for (const rid of order) {
    const target = intents[rid];
    const other = occupant.get(cellKey(target));
    const blockedByStayer = other !== undefined && other !== rid && !(other in intents);
    const headOn = other !== undefined && other !== rid && sameCell(intents[other], positions[rid]);
    const taken = claimed.has(cellKey(target));
    if (taken || blockedByStayer || headOn) {
      yielded.add(rid);
      reasons[rid] = { why: headOn ? 'head-on' : blockedByStayer ? 'stayer' : 'claimed', round: 0, by: other };
      continue;
    }
    claimed.add(cellKey(target));
    moves.set(rid, target);
  }
  // A robot cannot move into a cell whose robot ends up staying; repeat until stable.
  let changed = true;
  let round = 0;
  while (changed) {
    changed = false;
    round += 1;
    const staying = new Set(Object.keys(positions).filter((rid) => !moves.has(rid)).map((rid) => cellKey(positions[rid])));
    for (const [rid, target] of [...moves.entries()]) {
      if (staying.has(cellKey(target))) {
        moves.delete(rid);
        yielded.add(rid);
        reasons[rid] = { why: 'fixpoint', round, by: occupant.get(cellKey(target)) };
        changed = true;
      }
    }
  }
  return { moves: Object.fromEntries(moves), yielded, reasons, order };
}

// simulator._priority: (battery >= 10, not rush, not loaded, index). Smaller is more important.
export const priorityOf = (r, index) => [r.battery >= CRITICAL_BATTERY, !r.rush, !r.loaded, index];

// simulator._patience: staggered by rank so two blocked robots never back off in the same tick.
export function patienceOf(id, priority, equal = false) {
  if (equal) return MAX_WAIT;
  const ranked = Object.keys(priority).sort((a, b) => compareTuples(priority[a], priority[b]));
  return MAX_WAIT + 2 * (ranked.length - 1 - ranked.indexOf(id));
}

const HEADINGS = { '1,0': 0, '0,1': 90, '-1,0': 180, '0,-1': 270 };

export function makeRobot(spec, index) {
  return {
    id: spec.id, color: spec.color, index,
    pos: [...spec.pos], target: spec.target ? [...spec.target] : null,
    rush: Boolean(spec.rush), loaded: Boolean(spec.loaded), battery: spec.battery ?? 80,
    path: [], detour: [], wait: 0, yielding: false, heading: spec.heading ?? 0,
  };
}

export function makeWorld(rows, specs) {
  return { tick: 0, layout: makeLayout(rows), robots: specs.map(makeRobot) };
}

const cloneRobot = (r) => ({ ...r, pos: [...r.pos], target: r.target && [...r.target], path: r.path.map((c) => [...c]), detour: r.detour.map((c) => [...c]) });

function astarStep(layout, r) {
  if (!(r.path.length > 1 && sameCell(r.path[0], r.pos) && sameCell(r.path[r.path.length - 1], r.target))) {
    r.path = findPath(layout, r.pos, r.target) ?? [];
  }
  return r.path.length > 1 ? r.path[1] : null;
}

function detour(layout, r, positions) {
  const others = new Set(Object.entries(positions).filter(([rid]) => rid !== r.id).map(([, p]) => cellKey(p)));
  const path = findPath(layout, r.pos, r.target, others);
  r.path = [];
  if (path && path.length > 1) {
    r.detour = path;
    return { cell: path[1], source: 'detour' };
  }
  r.detour = [];
  for (const [dx, dy] of DELTAS) {
    const n = [r.pos[0] + dx, r.pos[1] + dy];
    if (layout.driveable(n) && !others.has(cellKey(n))) return { cell: n, source: 'sidestep' };
  }
  return { cell: null, source: 'boxed' };
}

// One tick of the movement part of Simulator.step: plan every robot, arbitrate, then move or wait.
// Pure: returns the next world and a record of what was decided (for drawing). `onArrive(robot, world)`
// may hand an arrived robot a new target (the demo's stand-in for _work).
export function stepWorld(world, { equalPatience = false, onArrive } = {}) {
  const { layout } = world;
  const robots = world.robots.map(cloneRobot);
  const positions = Object.fromEntries(robots.map((r) => [r.id, r.pos]));
  const priority = Object.fromEntries(robots.map((r, i) => [r.id, priorityOf(r, i)]));
  const patience = Object.fromEntries(robots.map((r) => [r.id, patienceOf(r.id, priority, equalPatience)]));
  const waitBefore = Object.fromEntries(robots.map((r) => [r.id, r.wait]));
  const intents = {};
  const sources = {};
  for (const r of robots) {
    let plan = null;
    if (r.target && !sameCell(r.pos, r.target)) {
      if (r.wait > patience[r.id]) {
        r.wait = 0;
        plan = detour(layout, r, positions);
      } else if (r.detour.length > 1 && sameCell(r.detour[0], r.pos)) {
        plan = { cell: r.detour[1], source: 'detour' };
      } else {
        plan = { cell: astarStep(layout, r), source: 'route' };
      }
    }
    if (plan) sources[r.id] = plan.source;
    if (plan?.cell) intents[r.id] = plan.cell;
  }
  const { moves, yielded, reasons, order } = resolveMoves(positions, intents, priority);
  for (const r of robots) {
    const nxt = moves[r.id];
    if (nxt) {
      r.heading = HEADINGS[`${nxt[0] - r.pos[0]},${nxt[1] - r.pos[1]}`] ?? r.heading;
      r.pos = [...nxt];
      r.yielding = false;
      r.wait = 0;
      r.path = r.path.length > 1 && sameCell(r.path[1], nxt) ? r.path.slice(1) : [];
      r.detour = r.detour.length > 2 && sameCell(r.detour[1], nxt) ? r.detour.slice(1) : [];
    } else if (yielded.has(r.id)) {
      r.yielding = true;
      r.wait += 1;
    } else {
      r.yielding = false;
    }
  }
  const next = { ...world, tick: world.tick + 1, robots };
  if (onArrive) for (const r of robots) if (r.target && sameCell(r.pos, r.target)) onArrive(r, next);
  return {
    next,
    decision: { tick: next.tick, intents, sources, moves, yielded: [...yielded], reasons, order, priority, patience, waitBefore },
  };
}

// A short fingerprint of a world state (positions, waits, detours), for repeat and determinism checks.
export function stateKey(world, withTick = false) {
  const body = world.robots.map((r) => `${r.id}@${cellKey(r.pos)}w${r.wait}d${r.detour.map(cellKey).join('>')}`).join('|');
  return withTick ? `${world.tick}:${body}` : body;
}

// FNV-1a, 32-bit, as 8 hex digits.
export function hash32(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// mulberry32: a tiny seeded RNG (the demo's stand-in for random.Random(seed)).
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
