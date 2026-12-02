import { describe, expect, it } from 'vitest';
import { floorBounds, formatLength, metersToFeet } from './measure';

describe('floor measurements', () => {
  it('converts meters to feet', () => {
    expect(metersToFeet(1)).toBeCloseTo(3.28084, 5);
    expect(metersToFeet(16)).toBeCloseTo(52.49, 2);
  });

  it('labels a length in meters with feet alongside', () => {
    expect(formatLength(16)).toBe('16 m · 52.5 ft');
    expect(formatLength(10)).toBe('10 m · 32.8 ft');
    expect(formatLength(1)).toBe('1 m · 3.3 ft');
  });

  it('measures the floor, ignoring squares with no floor and the editor ring', () => {
    const cells = [
      ['ghost', 'ghost', 'ghost', 'ghost', 'ghost'],
      ['ghost', 'void', 'void', 'void', 'ghost'],
      ['ghost', 'void', 'rack', 'aisle', 'ghost'],
      ['ghost', 'void', 'aisle', 'dock', 'ghost'],
      ['ghost', 'ghost', 'ghost', 'ghost', 'ghost'],
    ];
    expect(floorBounds(cells)).toEqual({ x: 2, y: 2, width: 2, height: 2 });
  });

  it('has no measurement when there is no floor', () => {
    expect(floorBounds([['void', 'ghost']])).toBeNull();
    expect(floorBounds(null)).toBeNull();
  });
});
