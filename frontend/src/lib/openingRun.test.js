import { describe, expect, it } from 'vitest';
import { OPENING_SESSION, startOpeningRun } from './openingRun';

describe('opening screen run', () => {
  it('is the built-in warehouse, 4 robots, steady orders, endless', () => {
    expect(OPENING_SESSION.layout_id).toBe('default');
    expect(OPENING_SESSION.robot_count).toBe(4);
    expect(OPENING_SESSION.orders).toMatchObject({ rate_per_100: 6, rush_fraction: 0.1 });
    expect(OPENING_SESSION.stop).toEqual({ type: 'manual', value: null });
  });

  it('creates the session, then presses play', async () => {
    const calls = [];
    const api = {
      createSession: async (body) => { calls.push(['create', body.layout_id]); return { id: 'ses_1' }; },
      controlSession: async (id, action) => { calls.push(['control', id, action]); return {}; },
    };
    await expect(startOpeningRun(api)).resolves.toBe('ses_1');
    expect(calls).toEqual([['create', 'default'], ['control', 'ses_1', 'play']]);
  });
});
