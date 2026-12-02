// A scripted Layout Studio session for the Part 5 demo: strokes of grow actions in ghost-ring
// coordinates. Each step reads the current floor (it may have grown mid-stroke) and returns [x, y].
export const START_CELLS = Array.from({ length: 4 }, () => Array(6).fill('aisle'));

const W = (c) => c[0].length;
const H = (c) => c.length;

// Paint a run of cells along one side; the first step lands on the ghost ring and grows the floor.
const growRight = { brush: 'aisle', name: 'grow →', steps: [(c) => [W(c) + 1, 1], ...[2, 3, 4].map((y) => (c) => [W(c), y])] };
const growDown = { brush: 'aisle', name: 'grow ↓', steps: [(c) => [1, H(c) + 1], ...[2, 3, 4, 5, 6, 7].map((x) => (c) => [x, H(c)])] };
const growLeft = { brush: 'aisle', name: 'grow ←', steps: [() => [0, 1], ...[2, 3, 4, 5].map((y) => () => [1, y])] };
const rackRow = (y) => ({ brush: 'rack', name: 'racks', steps: [3, 4, 5, 6, 7].map((x) => () => [x, y]) });
const notch = { brush: 'void', name: 'cut', steps: [(c) => [W(c), 1], (c) => [W(c) - 1, 1]] };
const single = (brush, name, x, y) => ({ brush, name, steps: [() => [x, y]] });

export const SCRIPT = [
  growRight,
  growDown,
  rackRow(2),
  rackRow(4),
  growLeft,
  notch,
  single('charger', 'charger', 1, 5),
  single('packing', 'packing', 4, 5),
];

// Every grow action of the script, flattened: { index, name, make() } where make() reads the live cells.
export function scriptActions(getCells, firstStroke = 1) {
  return SCRIPT.flatMap((stroke, i) => stroke.steps.map((step) => ({
    index: i,
    name: stroke.name,
    make: () => {
      const [x, y] = step(getCells());
      return { type: 'grow', x, y, brush: stroke.brush, stroke: firstStroke + i };
    },
  })));
}
