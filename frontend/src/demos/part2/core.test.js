import { describe, expect, it } from 'vitest';
import {
  astarTrace, bfsTrace, createTrainer, decide, findPath, greedyAction, hybridMap, makeLayout, margin, planTrip,
  qUpdate, snapToDestination, traceState,
} from './core';

const grid = (rows) => rows.map((r) => [...r].map((c) => (c === '#' ? 'rack' : 'aisle')));
const open3 = makeLayout({ width: 3, height: 3, cells: grid(['...', '...', '...']) });
// Same 5x4 floor checked against backend find_path: (2,2) -> (4,0) = [(2,2),(2,3),(3,3),(4,3),(4,2),(4,1),(4,0)]
const walled = makeLayout({ width: 5, height: 4, cells: grid(['.....', '.###.', '...#.', '.....']), destinations: [[4, 0]] });

describe('A* port', () => {
  it('matches backend find_path tie-breaking on an open 3x3', () => {
    const t = astarTrace(open3, [0, 0], [2, 2]);
    expect(t.path).toEqual([[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]]);
    expect(t.steps).toHaveLength(9);
  });
  it('matches backend find_path around racks', () => {
    expect(findPath(walled, [2, 2], [4, 0])).toEqual([[2, 2], [2, 3], [3, 3], [4, 3], [4, 2], [4, 1], [4, 0]]);
  });
  it('returns null for a rack goal and [start] for start == goal', () => {
    expect(findPath(walled, [0, 0], [1, 1])).toBeNull();
    expect(findPath(walled, [0, 0], [0, 0])).toEqual([[0, 0]]);
  });
  it('explores fewer cells than BFS for the same shortest length', () => {
    const big = makeLayout({ width: 12, height: 8, cells: grid(Array(8).fill('............')) });
    const a = astarTrace(big, [0, 0], [11, 0]);
    const b = bfsTrace(big, [0, 0], [11, 0]);
    expect(a.path).toHaveLength(b.path.length);
    expect(a.steps.length).toBeLessThan(b.steps.length);
    const s = traceState(big, a, a.steps.length);
    expect(s.closed).toBe(a.steps.length);
    expect(s.done).toBe(true);
  });
});

describe('Q-learning port', () => {
  it('reproduces the notebook corridor numbers', () => {
    // 5 cells, actions [left, right] in the notebook; here rows of 4 with right = index 3.
    const q = Array.from({ length: 5 }, () => [0, 0, 0, 0]);
    expect(qUpdate(q, 3, 3, 10, 4, true, 0.1, 0.95)).toBeCloseTo(1.0, 10);
    expect(qUpdate(q, 2, 3, -1, 3, false, 0.1, 0.95)).toBeCloseTo(-0.005, 10);
  });
  it('trains a corridor so the greedy policy walks right', () => {
    const corridor = makeLayout({ width: 5, height: 1, cells: grid(['.....']), destinations: [[4, 0]] });
    const t = createTrainer(corridor, [4, 0], undefined, 1);
    t.run(300);
    for (let s = 0; s < 4; s++) expect(greedyAction([t.q[s * 4], t.q[s * 4 + 1], t.q[s * 4 + 2], t.q[s * 4 + 3]])).toBe(3);
    expect(t.episode).toBe(300);
    expect(t.steps.at(-1)).toBeLessThan(20);
  });
});

describe('routing rule (simulator._decide)', () => {
  it('greedy is argmax first index; margin is best minus runner-up', () => {
    expect(greedyAction([1, 3, 3, 0])).toBe(1);
    expect(margin([1, 3, 2.4, 0])).toBeCloseTo(0.6);
    expect(margin([1, 3, 3, 0])).toBe(0);
  });
  it('hybrid trusts Q only when confident and the move is driveable', () => {
    const table = Array.from({ length: 20 }, () => [0, 0, 0, 0]);
    table[walled.index(0, 0)] = [0, 0, 0, 2]; // right, margin 2
    table[walled.index(0, 1)] = [0, 0.3, 0, 0]; // down, margin 0.3
    table[walled.index(0, 2)] = [0, 0, 0, 5]; // right into... (1,2) is aisle
    table[walled.index(0, 3)] = [0, 0, 5, 0]; // left: off the map
    const ctx = { layout: walled, mode: 'hybrid', table, dest: [4, 0], margin: 0.5 };
    expect(decide(ctx, [0, 0]).source).toBe('q');
    expect(decide(ctx, [0, 1]).source).toBe('astar');
    expect(decide({ ...ctx, margin: 0.2 }, [0, 1]).source).toBe('q');
    expect(decide(ctx, [0, 3]).source).toBe('astar');
    expect(decide({ ...ctx, mode: 'q_only' }, [0, 3]).reason).toBe('wall');
    expect(decide({ ...ctx, mode: 'q_only', table: null }, [0, 3]).reason).toBe('untrained');
    expect(decide({ ...ctx, dest: [0, 3] }, [0, 0]).source).toBe('astar'); // not a destination
    const m = hybridMap(walled, table, [4, 0], 0.5);
    expect(m.q).toBe(2);
  });
  it('q-only falls back to A* for the rest of the trip after a wall', () => {
    const table = Array.from({ length: 20 }, () => [1, 0, 0, 0]); // always "up"
    const trip = planTrip({ layout: walled, mode: 'q_only', table, start: [0, 3], dest: [4, 0] });
    expect(trip.arrived).toBe(true);
    expect(trip.fallback.reason).toBe('wall');
    expect(trip.moves.slice(0, 3).every((m) => m.source === 'q')).toBe(true);
    expect(trip.moves.at(-1).source).toBe('astar');
  });
  it('snaps a goal click to the nearest destination', () => {
    expect(snapToDestination(walled, [3, 0])).toEqual([4, 0]);
  });
});
