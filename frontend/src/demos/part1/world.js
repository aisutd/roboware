// Pure helpers for the Part 1 demo: browser twins of backend/app/simulation/grid.py and orders.py.
import { findBays, findShippingZones, pickFaces, cellKey } from '../../lib/grid';

const DELTAS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const BLOCKED = new Set(['rack', 'void']);

export const PRODUCT_NAMES = [
  'Wireless Mouse', 'USB-C Cable', 'Desk Lamp', 'Notebook Pack', 'Water Bottle', 'Headphones',
  'Phone Case', 'Power Bank', 'Keyboard', 'Monitor Stand', 'Webcam', 'Backpack',
  'Coffee Mug', 'Sticky Notes', 'Pen Set', 'HDMI Adapter', 'Mouse Pad', 'LED Strip',
  'Bluetooth Speaker', 'Smart Plug', 'Tape Roll', 'Scissors', 'Stapler', 'Desk Organizer',
];

export const cellsOf = (cells, kind) => {
  const out = [];
  cells.forEach((row, y) => row.forEach((k, x) => { if (k === kind) out.push([x, y]); }));
  return out;
};

// Same string the server hashes in Layout.fingerprint().
export const fingerprintSource = (cells) =>
  `${cells[0]?.length ?? 0}x${cells.length}:${cells.map((row) => row.join(',')).join(';')}`;

export async function fingerprint(cells) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(fingerprintSource(cells)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Breadth-first layers: layers[d] holds every cell first reached at distance d.
function bfsLayers(starts, canEnter) {
  const seen = new Set(starts.map(([x, y]) => cellKey(x, y)));
  const layers = [];
  let frontier = starts;
  while (frontier.length) {
    layers.push(frontier);
    const next = [];
    for (const [x, y] of frontier) {
      for (const [dx, dy] of DELTAS) {
        const nx = x + dx;
        const ny = y + dy;
        const key = cellKey(nx, ny);
        if (!seen.has(key) && canEnter(nx, ny)) { seen.add(key); next.push([nx, ny]); }
      }
    }
    frontier = next;
  }
  return { layers, seen };
}

// The outside of a shaped warehouse: no-floor cells connected to the grid border.
export function exteriorLayers(cells) {
  const h = cells.length;
  const w = cells[0]?.length ?? 0;
  const border = [];
  cells.forEach((row, y) => row.forEach((k, x) => {
    if (k === 'void' && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) border.push([x, y]);
  }));
  return bfsLayers(border, (x, y) => cells[y]?.[x] === 'void');
}

// What robots can drive to from one start cell (the server checks from the first charger).
export function reachLayers(cells, start) {
  if (!start) return { layers: [], seen: new Set() };
  return bfsLayers([start], (x, y) => cells[y]?.[x] !== undefined && !BLOCKED.has(cells[y][x]));
}

export function destinations(cells, products) {
  // Same order as the server: stocked pick faces first, then stations and zones.
  const stocked = new Set(products.map((p) => cellKey(p.face[0], p.face[1])));
  const faces = pickFaces(cells).filter(([x, y]) => stocked.has(cellKey(x, y)));
  return [...faces, ...['packing', 'dock', 'shipping', 'charger', 'unload'].flatMap((k) => cellsOf(cells, k))];
}

// Port of grid.assign_products: spread products evenly over the pick faces, one per face.
export function assignProducts(cells, count = 24) {
  const faces = pickFaces(cells);
  const n = Math.min(count, faces.length, PRODUCT_NAMES.length);
  return Array.from({ length: n }, (_, i) => {
    const capacity = 8 + (i * 5) % 9;
    const stock = i % 3 ? capacity : Math.max(2, Math.floor(capacity / 2) - 1);
    return { sku: `SKU-${String(i + 1).padStart(3, '0')}`, name: PRODUCT_NAMES[i], face: faces[Math.floor((i * faces.length) / n)], stock, capacity };
  });
}

// The eight validation rules of Layout.validate(), all evaluated (the server stops at the first failure).
export function checkWorld(cells, products) {
  const faces = new Set(pickFaces(cells).map(([x, y]) => cellKey(x, y)));
  const bays = findBays(cells);
  const zones = findShippingZones(cells);
  const chargers = cellsOf(cells, 'charger');
  const reach = reachLayers(cells, chargers[0]).seen;
  const misplaced = products.filter((p) => !faces.has(cellKey(p.face[0], p.face[1]))).map((p) => p.face);
  const strandedBays = bays.filter((b) => b.side === null).flatMap((b) => b.cells);
  const strandedZones = zones.filter((z) => z.side === null).flatMap((z) => z.cells);
  const unreachable = chargers.length ? destinations(cells, products).filter(([x, y]) => !reach.has(cellKey(x, y))) : [];
  const dropOffs = cellsOf(cells, 'dock').length + cellsOf(cells, 'shipping').length;
  const rules = [
    { id: 'packing', label: 'Packing desk', ok: cellsOf(cells, 'packing').length > 0 },
    { id: 'charger', label: 'Charger', ok: chargers.length > 0 },
    { id: 'dropoff', label: 'Drop-off', ok: dropOffs > 0 },
    { id: 'products', label: 'Stock on faces', ok: misplaced.length === 0, cells: misplaced },
    { id: 'unload', label: 'Unload bay', ok: bays.length > 0 },
    { id: 'bays-out', label: 'Bays → outside', ok: strandedBays.length === 0, cells: strandedBays },
    { id: 'zones-out', label: 'Drop-offs → outside', ok: strandedZones.length === 0, cells: strandedZones },
    { id: 'reach', label: 'All reachable', ok: chargers.length > 0 && unreachable.length === 0, cells: unreachable },
  ];
  return { rules, bays, zones, unreachable, misplaced, ok: rules.every((r) => r.ok) };
}

// Small seeded PRNG (mulberry32). Same seed, same stream: the idea behind the server's random.Random(seed).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mirror of OrderGenerator: one weighted coin per tick; on heads, 1-3 distinct SKUs, qty 1 or 2, sometimes rush.
export function createOrderStream(seed, skus, { ratePer100 = 6, sizeWeights = [0.5, 0.3, 0.2], rushFraction = 0.1 } = {}) {
  const rng = mulberry32(seed);
  let tick = 0;
  let count = 0;
  return {
    step() {
      tick += 1;
      const roll = rng();
      const p = Math.min(1, Math.max(0, ratePer100 / 100));
      if (!skus.length || roll >= p) return { tick, roll, order: null };
      const total = sizeWeights.reduce((a, b) => a + b, 0);
      let pick = rng() * total;
      let size = 1;
      for (let i = 0; i < sizeWeights.length; i += 1) { pick -= sizeWeights[i]; if (pick < 0) { size = i + 1; break; } }
      size = Math.min(size, skus.length);
      const pool = [...skus];
      const items = Array.from({ length: size }, () => {
        const sku = pool.splice(Math.floor(rng() * pool.length), 1)[0];
        return { sku, qty: [1, 1, 2][Math.floor(rng() * 3)] };
      });
      count += 1;
      return { tick, roll, order: { id: count, items, rush: rng() < rushFraction, tick } };
    },
  };
}
