import { describe, expect, it } from 'vitest';
import { DRAWN_KEYS, edgeKey } from './lifecycleEdges';
import { drain, initialLife, stepLife } from './lifecycle';

describe('lifecycle diagram', () => {
  it('has a line or tag for every transition the robot makes, battery drains included', () => {
    let life = initialLife();
    const seen = new Set();
    for (let t = 0; t < 600; t++) {
      life = stepLife(t % 37 === 5 ? drain(life, 15) : life);
      if (life.edge) seen.add(life.edge.join('>'));
    }
    const missing = [...seen].filter((e) => !DRAWN_KEYS.has(edgeKey(e.split('>'))));
    expect(missing).toEqual([]);
    expect(seen.size).toBeGreaterThan(12);
  });
});
