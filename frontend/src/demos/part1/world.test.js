import { describe, expect, it } from 'vitest';
import { assignProducts, checkWorld, createOrderStream, destinations, exteriorLayers, fingerprint, fingerprintSource, reachLayers } from './world';

const floor = (w, h) => Array.from({ length: h }, () => Array(w).fill('aisle'));

function tiny() {
  const c = floor(6, 5);
  c[0][0] = 'void'; c[0][1] = 'void';
  c[2][2] = 'rack'; c[2][3] = 'rack';
  c[4][0] = 'charger'; c[4][5] = 'packing';
  c[0][4] = 'unload'; c[0][5] = 'unload';
  c[4][2] = 'shipping';
  return c;
}

describe('part 1 world helpers', () => {
  it('hashes the same text as Layout.fingerprint()', async () => {
    const cells = [['void', 'aisle', 'rack'], ['charger', 'packing', 'unload']];
    expect(fingerprintSource(cells)).toBe('3x2:void,aisle,rack;charger,packing,unload');
    // Reference value from Python: hashlib.sha256(b"3x2:void,aisle,rack;charger,packing,unload").hexdigest()
    expect(await fingerprint(cells)).toBe('7d20f929f1a5d07ac2f3c0ef97f1a9131e02d1b631ec71e4faadd6e878ae147b');
  });

  it('floods the outside from border voids only', () => {
    const c = floor(5, 5);
    c[0][0] = 'void'; c[0][1] = 'void'; c[2][2] = 'void';
    const { layers, seen } = exteriorLayers(c);
    expect(layers[0]).toHaveLength(2);
    expect(seen.has('2,2')).toBe(false);
  });

  it('spreads BFS layers by distance and stops at racks', () => {
    const c = floor(3, 1);
    c[0][1] = 'rack';
    const { layers, seen } = reachLayers(c, [0, 0]);
    expect(layers).toHaveLength(1);
    expect(seen.has('2,0')).toBe(false);
  });

  it('places products evenly like assign_products', () => {
    const products = assignProducts(tiny(), 3);
    expect(products.map((p) => [p.stock, p.capacity])).toEqual([[3, 8], [13, 13], [9, 9]]);
    expect(destinations(tiny(), products).length).toBe(3 + 1 + 1 + 1 + 2);
  });

  it('passes a valid floor and flags boxed-in destinations and zones with no outside', () => {
    const c = tiny();
    expect(checkWorld(c, assignProducts(c, 3)).ok).toBe(true);
    const walled = tiny();
    walled[3][5] = 'rack'; walled[4][4] = 'rack'; // box in the packing desk at (5, 4)
    const result = checkWorld(walled, []);
    expect(result.rules.find((r) => r.id === 'reach').ok).toBe(false);
    expect(result.unreachable).toContainEqual([5, 4]);
    const inner = tiny();
    inner[2][1] = 'shipping'; // surrounded by floor: touches no outside
    expect(checkWorld(inner, []).rules.find((r) => r.id === 'zones-out').ok).toBe(false);
  });

  it('repeats the same order stream for the same seed', () => {
    const run = (seed) => { const s = createOrderStream(seed, ['A', 'B', 'C'], { ratePer100: 30 }); return Array.from({ length: 50 }, () => s.step().order); };
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(7));
    expect(run(42).filter(Boolean).length).toBeGreaterThan(5);
  });
});
