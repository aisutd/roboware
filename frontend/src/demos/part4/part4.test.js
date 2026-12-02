import { describe, expect, it } from 'vitest';
import { createFrameQueue, QUEUE_SIZE } from './frameQueue';
import { formatBytes, measureRates } from './rates';

describe('drop-oldest frame queue', () => {
  it('matches the backend queue size', () => {
    expect(QUEUE_SIZE).toBe(8);
    expect(createFrameQueue().size).toBe(8);
  });

  it('keeps every frame while there is room', () => {
    const q = createFrameQueue(3);
    expect(q.offer(1)).toBeNull();
    expect(q.offer(2)).toBeNull();
    expect(q.offer(3)).toBeNull();
    expect(q.snapshot()).toEqual([1, 2, 3]);
  });

  it('drops the oldest frame when full and keeps the newest', () => {
    const q = createFrameQueue(3);
    [1, 2, 3].forEach((n) => q.offer(n));
    expect(q.offer(4)).toBe(1);
    expect(q.offer(5)).toBe(2);
    expect(q.snapshot()).toEqual([3, 4, 5]);
    expect(q.length).toBe(3);
  });

  it('delivers oldest first and never blocks the producer', () => {
    const q = createFrameQueue(2);
    for (let i = 1; i <= 100; i += 1) q.offer(i);
    expect(q.take()).toBe(99);
    expect(q.take()).toBe(100);
    expect(q.take()).toBeNull();
  });
});

describe('stream rates', () => {
  it('counts frames, ticks and bytes over the window', () => {
    const samples = [
      { t: 0, tick: 0, bytes: 100 },
      { t: 500, tick: 50, bytes: 100 },
      { t: 1000, tick: 100, bytes: 300 },
      { t: 1500, tick: 150, bytes: 300 },
      { t: 2000, tick: 200, bytes: 300 },
    ];
    const r = measureRates(samples, 2000);
    expect(r.fps).toBe(3);
    expect(r.tps).toBe(150);
    expect(r.bytesPerFrame).toBe(300);
    expect(r.bytesPerSec).toBe(900);
  });

  it('is zero with no recent frames', () => {
    expect(measureRates([{ t: 0, tick: 5, bytes: 10 }], 5000).fps).toBe(0);
  });

  it('formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(20480)).toBe('20 KB');
  });
});
