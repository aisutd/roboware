// Real-world size of the warehouse floor: every square is 1 m × 1 m.
export const METERS_PER_CELL = 1;
const FEET_PER_METER = 3.28084;

export const metersToFeet = (meters) => meters * FEET_PER_METER;

// "16 m · 52.5 ft"
export function formatLength(meters) {
  return `${meters} m · ${metersToFeet(meters).toFixed(1)} ft`;
}

// The smallest box holding every square of real floor (not "no floor" and not the editor's ghost ring),
// in cell coordinates of `cells`. Null when there is no floor at all.
export function floorBounds(cells) {
  if (!cells?.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  cells.forEach((row, y) => row.forEach((kind, x) => {
    if (kind === 'void' || kind === 'ghost') return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }));
  if (minX === Infinity) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}
