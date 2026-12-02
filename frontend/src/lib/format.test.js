import { describe, expect, it } from 'vitest';
import { formatCount, formatDecimal, formatDuration, formatMetric, formatPercent, formatRate, perMinute } from './format';

describe('number formatting', () => {
  it('groups thousands in counts', () => {
    expect(formatCount(2000)).toBe('2,000');
    expect(formatCount(96)).toBe('96');
    expect(formatCount(null)).toBe('—');
  });

  it('turns simulation ticks into readable time (1 tick = 0.6 s)', () => {
    expect(formatDuration(0)).toBe('0 s');
    expect(formatDuration(46.85)).toBe('28 s');
    expect(formatDuration(100)).toBe('1 min');
    expect(formatDuration(133)).toBe('1 min 20 s');
    expect(formatDuration(2000)).toBe('20 min');
    expect(formatDuration(6500)).toBe('1 h 5 min');
    expect(formatDuration(undefined)).toBe('—');
  });

  it('shows throughput per minute (100 ticks = 1 minute)', () => {
    expect(perMinute(4.8)).toBeCloseTo(4.8);
    expect(formatRate(4.8)).toBe('4.8 / min');
    expect(formatRate(5)).toBe('5 / min');
    expect(formatRate(0.04)).toBe('0.04 / min');
  });

  it('shows shares as percentages', () => {
    expect(formatPercent(0.117)).toBe('11.7%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(0.0004)).toBe('<0.1%');
  });

  it('trims decimals', () => {
    expect(formatDecimal(40.84)).toBe('40.8');
    expect(formatDecimal(3)).toBe('3');
    expect(formatDecimal(0.117, 2)).toBe('0.12');
  });

  it('formats each summary metric in its own unit', () => {
    expect(formatMetric('avg_cycle_time', 46.85)).toBe('28 s');
    expect(formatMetric('throughput_per_100', 4.8)).toBe('4.8 / min');
    expect(formatMetric('fallback_share', 0.25)).toBe('25%');
    expect(formatMetric('wait_events', 1530)).toBe('1,530');
    expect(formatMetric('steps_per_delivery', 40.84)).toBe('40.8');
    expect(formatMetric('anything', null)).toBe('—');
  });
});
