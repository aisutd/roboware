// Pure helpers for the Part 6 demo. They only read the app's real data (sprite paths, the SFX gate,
// robot names) and re-express it; nothing here is drawn from invented values.
import { createSfxGate } from '../../lib/sfxGate';
import { ROBOT_NAMES, hashString, robotName } from '../../lib/robotNames';

const CELL = /M(-?\d+) (-?\d+)h1v1h-1z/g;

// Reads a pixelPath() string back into its unit cells, in the order they were written (row by row).
export function decodePixelPath(d) {
  return [...d.matchAll(CELL)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
}

// A sprite made of colour layers ({ fill, d }) -> its grid of letters, the cells in reading order and the
// per-cell path chunk. Layers that are not unit squares (a backdrop rect) are skipped. letters names the
// layers in palette order, as in the source file; a mono icon is one layer drawn with 'B'.
export function spriteGrid(layers, letters = 'B') {
  const cells = [];
  layers.forEach((layer, index) => {
    const letter = letters[index] ?? String.fromCharCode(65 + index);
    for (const c of decodePixelPath(layer.d)) cells.push({ ...c, layer: index, letter, fill: layer.fill });
  });
  const w = Math.max(0, ...cells.map((c) => c.x)) + 1;
  const h = Math.max(0, ...cells.map((c) => c.y)) + 1;
  cells.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = Array.from({ length: h }, () => Array(w).fill('.'));
  for (const c of cells) rows[c.y][c.x] = c.letter;
  return { w, h, rows: rows.map((r) => r.join('')), cells: cells.map((c) => ({ ...c, chunk: `M${c.x} ${c.y}h1v1h-1z` })) };
}

// A deterministic burst of warehouse events (sim-time ms), shaped like a busy few seconds on the floor.
const PATTERN = [
  'order', 'picked', 'picked', 'chatter', 'picked', 'packed', 'order', 'picked', 'delivered', 'picked',
  'chatter', 'packed', 'rush', 'picked', 'order', 'horn', 'reverse', 'pallet', 'pallet', 'picked',
  'restock', 'packed', 'chatter', 'delivered', 'picked', 'charged', 'order', 'picked', 'packed', 'delivered',
];
export function burstEvents() {
  let t = 0;
  return PATTERN.map((name, i) => {
    const event = { id: i, name, t };
    t += 140 + (hashString(`burst:${i}`) % 260);
    return event;
  });
}

// Feeds a burst through a fresh copy of the real gate at a sim speed: events arrive speed times faster.
export function runGate(events, speed, options) {
  const gate = createSfxGate(options);
  return events.map((e) => ({ ...e, at: e.t / speed, allowed: gate.allow(e.name, e.t / speed) }));
}

// Zoom about an anchor: the point under the pointer stays put. t is the board translation, a the pointer,
// both measured from the viewport centre; r is the zoom ratio. t' = a - r(a - t).
export const zoomAbout = (t, a, r) => ({ x: a.x - r * (a.x - t.x), y: a.y - r * (a.y - t.y) });

// Where screen point p lands on the board for translation t and scale s (inverse of the camera).
export const toBoard = (p, t, s) => ({ x: (p.x - t.x) / s, y: (p.y - t.y) / s });

// Fit: the largest scale that shows the whole board in the space the panels leave free (24 px margin).
export function fitScale(view, board, inset) {
  const freeW = view.w - inset.left - inset.right - 24;
  const freeH = view.h - inset.top - inset.bottom - 24;
  return Math.max(0.05, Math.min(3, freeW / board.w, freeH / board.h));
}

// The crew for a session seed: every robot's slot in the 40-name ring (start + 7(n - 1) mod 40).
export function crew(seed, count = 8) {
  const start = hashString(String(seed)) % ROBOT_NAMES.length;
  return Array.from({ length: count }, (_, i) => {
    const id = `R${i + 1}`;
    return { id, index: (start + i * 7) % ROBOT_NAMES.length, name: robotName(id, seed) };
  });
}
