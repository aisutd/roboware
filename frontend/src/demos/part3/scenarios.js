// Hand-made grids for the arbiter demo. '#' wall, '.' floor. Robots list order = index tie-break.
import { ROBOT_COLORS } from '../../lib/pet';

const C = Object.fromEntries(ROBOT_COLORS.map((color, i) => [`R${i + 1}`, color]));
const bot = (id, pos, target, extra = {}) => ({ id, pos, target, color: C[id], ...extra });

export const SCENARIOS = [
  {
    id: 'head-on',
    name: 'Head-on',
    tag: 'one-wide aisle',
    rows: [
      '#########',
      '####.####',
      '#.......#',
      '#########',
    ],
    robots: [bot('R1', [1, 2], [7, 2], { heading: 0 }), bot('R2', [6, 2], [1, 2], { heading: 180 })],
  },
  {
    id: 'swap',
    name: 'Swap',
    tag: 'no passing through',
    rows: [
      '######',
      '#....#',
      '#....#',
      '#....#',
      '######',
    ],
    robots: [bot('R1', [2, 2], [3, 2], { heading: 0 }), bot('R2', [3, 2], [2, 2], { heading: 180 })],
  },
  {
    id: 'chain',
    name: 'Chain',
    tag: 'fixpoint cascade',
    rows: [
      '######.####',
      '######.####',
      '######.####',
      '#..........',
      '######.####',
      '######.####',
      '######.####',
    ],
    robots: [
      bot('R1', [6, 1], [6, 6], { rush: true, heading: 90 }),
      bot('R2', [4, 3], [10, 3]),
      bot('R3', [3, 3], [9, 3]),
      bot('R4', [2, 3], [8, 3]),
      bot('R5', [1, 3], [7, 3]),
    ],
  },
  {
    id: 'crossing',
    name: '4-way crossing',
    tag: 'priority claims',
    rows: [
      '####..####',
      '####..####',
      '####..####',
      '####..####',
      '..........',
      '..........',
      '####..####',
      '####..####',
      '####..####',
      '####..####',
    ],
    robots: [
      bot('R1', [4, 2], [4, 9], { heading: 90 }),
      bot('R2', [7, 4], [0, 4], { loaded: true, heading: 180 }),
      bot('R3', [5, 8], [5, 0], { rush: true, heading: 270 }),
      bot('R4', [2, 5], [9, 5], { heading: 0 }),
      bot('R5', [4, 1], [4, 8], { heading: 90 }),
      bot('R6', [1, 5], [8, 5], { heading: 0 }),
    ],
  },
  {
    id: 'detour',
    name: 'Deadlock → detour',
    tag: 'route around',
    rows: [
      '#########',
      '#.......#',
      '#.#####.#',
      '#.......#',
      '#########',
    ],
    robots: [bot('R1', [1, 3], [7, 3], { loaded: true, heading: 0 }), bot('R2', [6, 3], [2, 3], { heading: 180 })],
  },
];
