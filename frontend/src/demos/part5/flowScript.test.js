import { describe, expect, it } from 'vitest';
import { initialSessionState, sessionReducer } from '../../services/sessionStream';
import { GRID, advance, frameOf, initialSim, routeTo, snapshotOf } from './flowScript';

const run = (ticks) => {
  let sim = initialSim();
  const sims = [];
  for (let i = 0; i < ticks; i += 1) { sim = advance(sim); sims.push(sim); }
  return sims;
};

describe('part 5 flow slide script', () => {
  it('routes over aisle cells only, one step at a time', () => {
    const path = routeTo([5, 0], [9, 4]);
    expect(path.at(-1)).toEqual([9, 4]);
    let prev = [5, 0];
    for (const cell of path) {
      expect(GRID[cell[1]][cell[0]]).toBe('.');
      expect(Math.abs(cell[0] - prev[0]) + Math.abs(cell[1] - prev[1])).toBe(1);
      prev = cell;
    }
  });

  it('picks then delivers orders, counting deliveries', () => {
    const sims = run(60);
    const events = sims.flatMap((s) => s.events.map((e) => e.type));
    expect(events.slice(0, 4)).toEqual(['picked', 'delivered', 'picked', 'delivered']);
    const last = sims.at(-1);
    expect(last.delivered).toBe(12 + events.filter((t) => t === 'delivered').length);
    expect(last.orders.length).toBeGreaterThanOrEqual(3);
    expect(last.orders.length).toBeLessThanOrEqual(4);
  });

  it('is deterministic', () => {
    expect(JSON.stringify(run(40))).toBe(JSON.stringify(run(40)));
  });

  it('feeds the real sessionReducer without errors', () => {
    let state = sessionReducer(initialSessionState, snapshotOf(initialSim()));
    for (const sim of run(30)) state = sessionReducer(state, frameOf(sim));
    expect(state.tick).toBe(30);
    expect(state.robots.map((r) => r.id)).toEqual(['R1', 'R2']);
    expect(state.stats.delivered).toBeGreaterThan(12);
  });
});
