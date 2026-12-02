import { describe, expect, it } from 'vitest';
import { emptyLayoutHistory, layoutHistoryReducer } from '../../lib/layoutHistory';
import { initialSessionState, sessionReducer } from '../../services/sessionStream';
import { SCRIPT, START_CELLS, scriptActions } from './editorScript';
import { changedSlices, digest, messageChip, ratePerSecond, replay, shouldDrop, sparkPoints } from './pipeline';

const frame = (tick, extra = {}) => ({ type: 'frame', tick, robots: [{ id: 'R1', x: tick % 5, y: 1 }], stats: { delivered: tick }, events: [], ...extra });

describe('part 5 stream helpers', () => {
  it('labels messages and drops only frames, deterministically', () => {
    expect(messageChip(frame(12, { events: [{ type: 'picked' }] }))).toEqual({ type: 'frame', label: 't12', events: 1 });
    expect(messageChip({ type: 'connected' }).label).toBe('connected');
    const kept = [1, 2, 3, 4, 5, 6].filter((seq) => !shouldDrop(frame(seq), seq, 'lossy'));
    expect(kept).toEqual([3, 6]);
    expect(shouldDrop({ type: 'snapshot' }, 1, 'lossy')).toBe(false);
    expect(shouldDrop(frame(1), 1, 'all')).toBe(false);
  });

  it('spots new references and keeps unchanged slices', () => {
    const a = sessionReducer(initialSessionState, { type: 'snapshot', tick: 0, robots: [], stats: { delivered: 0 }, layout: { width: 2, height: 2 } });
    const b = sessionReducer(a, frame(3));
    const changed = changedSlices(a, b);
    expect(changed).toContain('robots');
    expect(changed).not.toContain('metricSamples');
    expect(changed).not.toContain('layout');
  });

  it('replays the same messages into the same state', () => {
    const base = sessionReducer(initialSessionState, { type: 'snapshot', tick: 0, robots: [], stats: { delivered: 0 } });
    const msgs = Array.from({ length: 40 }, (_, i) => frame(i + 1, { events: [{ type: 'picked', robot: 'R1' }] }));
    const live = msgs.reduce(sessionReducer, base);
    expect(digest(JSON.stringify(replay(sessionReducer, base, msgs)))).toBe(digest(JSON.stringify(live)));
    expect(digest('a')).not.toBe(digest('b'));
    expect(live.recentEvents).toHaveLength(40);
    expect(live.metricSamples.map((s) => s.tick)).toEqual([0, 10, 20, 30, 40]);
  });

  it('computes rates and sparklines', () => {
    expect(ratePerSecond([0, 500, 1500, 1900], 2000)).toBe(2);
    expect(sparkPoints([{ d: 0 }], 'd', 10, 10)).toBe('');
    expect(sparkPoints([{ d: 0 }, { d: 2 }], 'd', 10, 10)).toBe('0.0,10.0 10.0,0.0');
  });
});

describe('part 5 editor script', () => {
  it('grows the floor and undoes one stroke per step', () => {
    let state = layoutHistoryReducer(emptyLayoutHistory, { type: 'load', cells: START_CELLS });
    for (const { make } of scriptActions(() => state.present)) state = layoutHistoryReducer(state, make());
    expect(state.present[0]).toHaveLength(8);
    expect(state.present).toHaveLength(5);
    expect(state.past).toHaveLength(SCRIPT.length);
    expect(state.present[4][0]).toBe('charger');
    expect(state.present[0][7]).toBe('void');
    expect(state.present.flat().filter((k) => k === 'rack')).toHaveLength(10);
    expect(state.present.flat().filter((k) => k === 'void')).toHaveLength(2);
    for (let i = 0; i < SCRIPT.length; i += 1) state = layoutHistoryReducer(state, { type: 'undo' });
    expect(state.present).toEqual(START_CELLS);
  });
});
