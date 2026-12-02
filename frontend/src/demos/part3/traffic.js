// A small seeded warehouse for the "same seed, same run" moment: robots get random jobs from one RNG,
// move through the real arbiter, and every tick is fingerprinted. Pure: a run is a plain value.
import { ROBOT_COLORS } from '../../lib/pet';
import { cellKey, hash32, makeWorld, stateKey, stepWorld } from './engine';

export const TRAFFIC_ROWS = [
  '...............',
  '..##.##.##.##..',
  '..##.##.##.##..',
  '...............',
  '..##.##.##.##..',
  '..##.##.##.##..',
  '...............',
];
const ROBOTS = 6;
const FREE = TRAFFIC_ROWS.flatMap((row, y) => [...row].flatMap((ch, x) => (ch === '#' ? [] : [[x, y]])));

// mulberry32 with its state carried in the run (the stand-in for random.Random(seed)).
function draw(rng) {
  const a = (rng.a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  rng.a = a;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pick(rng, avoid) {
  const options = FREE.filter((c) => !avoid.has(cellKey(c)));
  return options[Math.floor(draw(rng) * options.length)];
}

export function createTraffic(seed) {
  const rng = { a: seed >>> 0 };
  const used = new Set();
  const specs = [];
  for (let i = 0; i < ROBOTS; i += 1) {
    const pos = pick(rng, used);
    used.add(cellKey(pos));
    specs.push({ id: `R${i + 1}`, color: ROBOT_COLORS[i], pos, target: null });
  }
  for (const s of specs) {
    s.target = pick(rng, new Set([...used, ...specs.filter((o) => o.target).map((o) => cellKey(o.target))]));
  }
  return { seed, rng: rng.a, world: makeWorld(TRAFFIC_ROWS, specs), trace: [], jobs: 0 };
}

export function stepTraffic(run) {
  const rng = { a: run.rng };
  let jobs = run.jobs;
  const onArrive = (r, world) => {
    const avoid = new Set(world.robots.flatMap((o) => [cellKey(o.pos), o.target ? cellKey(o.target) : '']));
    r.target = pick(rng, avoid);
    r.path = [];
    r.detour = [];
    r.wait = 0;
    jobs += 1;
  };
  const world = stepWorld(run.world, { onArrive }).next;
  return { ...run, rng: rng.a, world, jobs, trace: [...run.trace, hash32(stateKey(world, true))] };
}
