import { describe, expect, it } from 'vitest';
import { UI_ICONS, pixelPath } from '../../lib/pixelArt';
import { DOCK_SPRITE, CHARGER_SPRITE } from '../../lib/floorArt';
import { burstEvents, crew, decodePixelPath, fitScale, runGate, spriteGrid, toBoard, zoomAbout } from './helpers';

describe('part 6 demo helpers', () => {
  it('decodes a pixel path back into the rows it came from', () => {
    const rows = ['B.B', '.B.', 'BBB'];
    const grid = spriteGrid([{ fill: '#fff', d: pixelPath(rows) }]);
    expect(grid.rows).toEqual(rows);
    expect(grid.cells.map((c) => c.chunk).join('')).toBe(pixelPath(rows));
  });

  it('reads the real robot icon as a 7x7 grid', () => {
    const grid = spriteGrid([{ fill: '#fff', d: UI_ICONS.robot }]);
    expect(grid.h).toBe(7);
    expect(grid.cells.length).toBe(decodePixelPath(UI_ICONS.robot).length);
  });

  it('keeps colour layers and skips a non-unit backdrop', () => {
    expect(spriteGrid(DOCK_SPRITE, 'GLHWX').w).toBe(13);
    const charger = spriteGrid(CHARGER_SPRITE, '-OEY');
    expect(charger.cells.every((c) => c.layer > 0)).toBe(true);
  });

  it('lets fewer sounds through as the sim speeds up', () => {
    const events = burstEvents();
    const passed = (speed) => runGate(events, speed).filter((e) => e.allowed).length;
    expect(passed(1)).toBeGreaterThan(passed(10));
    expect(runGate(events, 10)).toEqual(runGate(events, 10));
  });

  it('keeps the point under the pointer fixed when zooming', () => {
    const t = { x: 30, y: -12 };
    const a = { x: 140, y: 75 };
    const before = toBoard(a, t, 1.5);
    const after = toBoard(a, zoomAbout(t, a, 2 / 1.5), 2);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('fits a board into the space the panels leave', () => {
    expect(fitScale({ w: 624, h: 424 }, { w: 300, h: 200 }, { top: 0, right: 0, bottom: 0, left: 0 })).toBe(2);
    expect(fitScale({ w: 624, h: 424 }, { w: 300, h: 200 }, { top: 0, right: 0, bottom: 0, left: 300 })).toBe(1);
  });

  it('never repeats a name within a crew', () => {
    for (const seed of ['a', 'b', 'session-42']) {
      expect(new Set(crew(seed).map((r) => r.name)).size).toBe(8);
    }
  });
});
