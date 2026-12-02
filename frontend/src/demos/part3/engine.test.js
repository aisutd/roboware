import { describe, expect, test } from 'vitest';
import { compareTuples, findPath, makeLayout, makeWorld, patienceOf, priorityOf, resolveMoves, seededRandom, stateKey, stepWorld } from './engine';
import { SCENARIOS } from './scenarios';
import parity from './parity.fixture.json';

const P = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v]));
const run = (scenario, ticks, opts) => {
  let w = makeWorld(scenario.rows, scenario.robots);
  const seen = [];
  for (let i = 0; i < ticks; i += 1) {
    w = stepWorld(w, opts).next;
    seen.push(stateKey(w));
  }
  return { w, seen };
};
const home = (w) => w.robots.every((r) => r.pos[0] === r.target[0] && r.pos[1] === r.target[1]);

// The four cases of backend/app/tests/test_collisions.py.
describe('resolveMoves (port of collisions.resolve_moves)', () => {
  test('higher priority wins a contested cell', () => {
    const { moves, yielded, reasons } = resolveMoves(P({ A: [0, 0], B: [2, 0] }), P({ A: [1, 0], B: [1, 0] }), { A: [1], B: [0] });
    expect(moves).toEqual({ B: [1, 0] });
    expect([...yielded]).toEqual(['A']);
    expect(reasons.A.why).toBe('claimed');
  });

  test('head-on swap is refused', () => {
    const { moves, yielded, reasons } = resolveMoves({ A: [0, 0], B: [1, 0] }, { A: [1, 0], B: [0, 0] }, { A: [0], B: [1] });
    expect(moves).toEqual({});
    expect(new Set(yielded)).toEqual(new Set(['A', 'B']));
    expect(reasons.A.why).toBe('head-on');
  });

  test('following into a vacated cell is allowed', () => {
    const { moves, yielded } = resolveMoves({ A: [0, 0], B: [1, 0] }, { A: [1, 0], B: [2, 0] }, { A: [0], B: [1] });
    expect(moves).toEqual({ A: [1, 0], B: [2, 0] });
    expect(yielded.size).toBe(0);
  });

  test('blocked chain waits together (fixpoint)', () => {
    const { moves, yielded, reasons } = resolveMoves({ A: [0, 0], B: [1, 0], C: [2, 0] }, { A: [1, 0], B: [2, 0] }, { A: [0], B: [1], C: [2] });
    expect(moves).toEqual({});
    expect(new Set(yielded)).toEqual(new Set(['A', 'B']));
    expect(reasons.B.why).toBe('stayer');
    expect(reasons.A.why).toBe('fixpoint');
  });

  test('a 2x2 rotation is allowed', () => {
    const pos = { A: [0, 0], B: [1, 0], C: [1, 1], D: [0, 1] };
    const { moves } = resolveMoves(pos, { A: [1, 0], B: [1, 1], C: [0, 1], D: [0, 0] }, { A: [0], B: [1], C: [2], D: [3] });
    expect(Object.keys(moves).length).toBe(4);
  });

  test('no overlaps or swaps over many random ticks', () => {
    const layout = makeLayout(parity.rows);
    const rng = seededRandom(0);
    const free = [];
    for (let y = 0; y < layout.height; y += 1) for (let x = 0; x < layout.width; x += 1) if (layout.driveable([x, y])) free.push([x, y]);
    let positions = {};
    for (let i = 0; i < 8; i += 1) positions[`R${i}`] = free.splice(Math.floor(rng() * free.length), 1)[0];
    for (let t = 0; t < 1000; t += 1) {
      const intents = {};
      for (const [rid, pos] of Object.entries(positions)) {
        const options = layout.neighbors(pos);
        if (options.length && rng() < 0.9) intents[rid] = options[Math.floor(rng() * options.length)];
      }
      const priority = Object.fromEntries(Object.keys(positions).map((rid) => [rid, [rng()]]));
      const { moves, yielded } = resolveMoves(positions, intents, priority);
      expect(new Set([...Object.keys(moves), ...yielded])).toEqual(new Set(Object.keys(intents)));
      for (const [a, ta] of Object.entries(moves)) {
        for (const [b, tb] of Object.entries(moves)) {
          if (a !== b) expect(ta[0] === positions[b][0] && ta[1] === positions[b][1] && tb[0] === positions[a][0] && tb[1] === positions[a][1]).toBe(false);
        }
      }
      positions = Object.fromEntries(Object.entries(positions).map(([rid, pos]) => [rid, moves[rid] ?? pos]));
      expect(new Set(Object.values(positions).map(String)).size).toBe(8);
    }
  });
});

describe('priority and patience', () => {
  test('critical battery, then rush, then loaded, then index', () => {
    const order = [
      { id: 'idx0', battery: 80 }, { id: 'loaded', battery: 80, loaded: true },
      { id: 'rush', battery: 80, rush: true }, { id: 'critical', battery: 5 },
    ].map((r, i) => [r.id, priorityOf(r, i)]).sort((a, b) => compareTuples(a[1], b[1])).map(([id]) => id);
    expect(order).toEqual(['critical', 'rush', 'loaded', 'idx0']);
  });

  test('patience is staggered by rank; the lowest-priority robot waits exactly MAX_WAIT', () => {
    const priority = { R1: [true, true, true, 0], R2: [true, true, false, 1], R3: [true, true, true, 2] };
    expect([patienceOf('R2', priority), patienceOf('R1', priority), patienceOf('R3', priority)]).toEqual([7, 5, 3]);
    expect(patienceOf('R2', priority, true)).toBe(3);
  });
});

test('A* breaks ties like heapq on (f, g, (x, y))', () => {
  const layout = makeLayout(['...', '...', '...']);
  expect(findPath(layout, [0, 0], [2, 2])).toEqual([[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]]);
  expect(findPath(layout, [0, 0], [2, 2], new Set(['2,2']))).toBeNull();
});

describe('demo scenarios', () => {
  const byId = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));

  test('head-on: the lower-priority robot sidesteps into the pocket and both get home', () => {
    expect(home(run(byId['head-on'], 14).w)).toBe(true);
  });

  test('head-on with equal patience livelocks: the same state comes back', () => {
    const { w, seen } = run(byId['head-on'], 30, { equalPatience: true });
    expect(home(w)).toBe(false);
    expect(new Set(seen).size).toBeLessThan(seen.length);
  });

  test('swap is never allowed, yet both arrive', () => {
    let w = makeWorld(byId.swap.rows, byId.swap.robots);
    for (let i = 0; i < 4; i += 1) {
      const { next, decision } = stepWorld(w);
      expect(decision.moves).toEqual({});
      expect(decision.reasons.R1.why).toBe('head-on');
      w = next;
    }
    expect(home(run(byId.swap, 10).w)).toBe(true);
  });

  test('chain: a rush robot claims the crossing and the queue behind is held by the fixpoint', () => {
    const w = makeWorld(byId.chain.rows, byId.chain.robots);
    const { decision } = stepWorld(stepWorld(w).next);
    expect(decision.reasons.R2.why).toBe('claimed');
    expect(['R3', 'R4', 'R5'].map((id) => decision.reasons[id].round)).toEqual([1, 2, 3]);
    expect(home(run(byId.chain, 10).w)).toBe(true);
  });

  test('crossing resolves by priority claims', () => {
    let w = makeWorld(byId.crossing.rows, byId.crossing.robots);
    let claims = 0;
    for (let i = 0; i < 12; i += 1) {
      const { next, decision } = stepWorld(w);
      claims += Object.values(decision.reasons).filter((r) => r.why === 'claimed').length;
      w = next;
    }
    expect(claims).toBeGreaterThan(2);
    expect(home(w)).toBe(true);
  });

  test('detour: the lower-priority robot routes around the block', () => {
    let w = makeWorld(byId.detour.rows, byId.detour.robots);
    let detoured = false;
    for (let i = 0; i < 25; i += 1) {
      const { next, decision } = stepWorld(w);
      if (decision.sources.R2 === 'detour') detoured = true;
      w = next;
    }
    expect(detoured).toBe(true);
    expect(home(w)).toBe(true);
  });
});

// Trajectories recorded from the real backend Simulator (see parity.fixture.json): the port must match tick for tick.
describe('parity with the Python simulator', () => {
  for (const c of parity.cases) {
    test(c.name, () => {
      let w = makeWorld(parity.rows, c.robots);
      c.ticks.forEach((expected, i) => {
        w = stepWorld(w).next;
        expect(w.robots.map((r) => r.pos), `tick ${i + 1}`).toEqual(expected);
      });
    });
  }
});
