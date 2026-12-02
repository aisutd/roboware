// The scripted round trip behind the Part 5 "Request → Update" slide: a tiny warehouse whose engine advances one
// tick at a time, and the WebSocket frame each tick would send. Pure functions, so the slide plays the same way
// every time and the tests can check it.

export const GRID = [
  '...........',
  '.RRR...RRR.',
  '...........',
  '.RRR...RRR.',
  '...........',
  'PP.......SS',
];
export const GRID_W = GRID[0].length;
export const GRID_H = GRID.length;

const PICKS = [[2, 2], [8, 0], [3, 4], [7, 2]]; // aisle cells next to the shelves R1 picks from, in turn
const DROP = [9, 4]; // aisle cell next to the shipping dock
const PATROL = [[0, 4], [0, 0]]; // R2 shuttles along the left aisle
const DELIVERED_SHOWN = 3; // ticks a delivered order stays in the list

const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const key = (c) => `${c[0]},${c[1]}`;
const walkable = ([x, y]) => GRID[y]?.[x] === '.';

// Shortest path from `from` to `to` over aisle cells (breadth-first), excluding `from`.
export function routeTo(from, to) {
  const prev = new Map([[key(from), null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    if (same(cur, to)) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = [cur[0] + dx, cur[1] + dy];
      if (!walkable(next) || prev.has(key(next))) continue;
      prev.set(key(next), cur);
      queue.push(next);
    }
  }
  if (!prev.has(key(to))) return [];
  const path = [];
  for (let c = to; c && !same(c, from); c = prev.get(key(c))) path.unshift(c);
  return path;
}

export function initialSim() {
  return {
    tick: 0,
    delivered: 12,
    nextId: 107,
    r1: { pos: [5, 0], route: [], carrying: false, pick: 0 },
    r2: { pos: [0, 2], route: [], stop: 0 },
    orders: [{ id: 104, status: 'queued' }, { id: 105, status: 'queued' }, { id: 106, status: 'queued' }],
    events: [],
  };
}

// One simulation tick: R1 works the order queue (shelf, then shipping dock), R2 patrols.
export function advance(sim) {
  const tick = sim.tick + 1;
  const events = [];
  let { delivered, nextId } = sim;
  let orders = sim.orders.filter((o) => o.status !== 'delivered' || tick - o.at < DELIVERED_SHOWN);

  let r1 = sim.r1;
  const goal1 = r1.carrying ? DROP : PICKS[r1.pick % PICKS.length];
  const route1 = r1.route.length ? r1.route : routeTo(r1.pos, goal1);
  r1 = { ...r1, pos: route1[0] ?? r1.pos, route: route1.slice(1) };
  const active = orders.findIndex((o) => o.status !== 'delivered');
  const setActive = (status) => { orders = orders.map((o, i) => (i === active ? { ...o, status, at: tick } : o)); };
  if (active >= 0 && orders[active].status === 'queued') setActive('picking');
  if (!r1.route.length && same(r1.pos, goal1) && active >= 0) {
    const order = orders[active].id;
    if (!r1.carrying) {
      r1 = { ...r1, carrying: true };
      setActive('picked');
      events.push({ type: 'picked', robot: 'R1', order });
    } else {
      r1 = { ...r1, carrying: false, pick: r1.pick + 1 };
      setActive('delivered');
      delivered += 1;
      orders = [...orders, { id: nextId, status: 'queued' }];
      nextId += 1;
      events.push({ type: 'delivered', robot: 'R1', order });
    }
  }

  let r2 = sim.r2;
  const goal2 = PATROL[r2.stop];
  const route2 = r2.route.length ? r2.route : routeTo(r2.pos, goal2);
  r2 = { ...r2, pos: route2[0] ?? r2.pos, route: route2.slice(1) };
  if (!r2.route.length && same(r2.pos, goal2)) r2 = { ...r2, stop: (r2.stop + 1) % PATROL.length };

  return { tick, delivered, nextId, r1, r2, orders, events };
}

const robotsOf = (sim) => [
  { id: 'R1', x: sim.r1.pos[0], y: sim.r1.pos[1], carrying: sim.r1.carrying ? [{ sku: 'box' }] : [] },
  { id: 'R2', x: sim.r2.pos[0], y: sim.r2.pos[1], carrying: [] },
];

// The message the backend would push over the WebSocket for this tick, in the real stream's shape.
export function frameOf(sim) {
  return {
    type: 'frame',
    tick: sim.tick,
    robots: robotsOf(sim),
    orders: sim.orders.map(({ id, status }) => ({ id, status })),
    stats: { delivered: sim.delivered },
    events: sim.events,
  };
}

// What the page shows before any frame has been reduced: the session as it was when it opened.
export function snapshotOf(sim) {
  return { ...frameOf(sim), type: 'snapshot', session: { id: 'ses_demo', status: 'paused' }, layout: null };
}
