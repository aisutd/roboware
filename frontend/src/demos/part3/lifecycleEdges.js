// The robot state machine drawn as three lanes (ORDER, POWER, RESTOCK) fed by a hub (parking → idle).
// Every line is straight or a right-angle elbow and no two lines cross; a lane's way back is a small tag
// ("→ parking", "→ idle") instead of a long line across the board.
export const NODE_W = 110;
export const NODE_H = 32;
const COL = [255, 395, 535, 675, 815]; // lane columns (box centres)
const ROW = { order: 70, power: 210, stock: 350 };
export const NODES = {
  idle: [80, ROW.power], parking: [80, 310],
  to_pick: [COL[0], ROW.order], picking: [COL[1], ROW.order], to_pack: [COL[2], ROW.order], queued_pack: [COL[2], 135],
  packing: [COL[3], ROW.order], to_dock: [COL[4], ROW.order],
  to_charger: [COL[0], ROW.power], charging: [COL[1], ROW.power],
  to_unload: [COL[0], ROW.stock], loading: [COL[1], ROW.stock], to_shelf: [COL[2], ROW.stock], restocking: [COL[3], ROW.stock],
};
export const PILL_W = 92;
export const PILLS = [
  { key: 'pill-order', x: 935, y: ROW.order, text: '→ parking' },
  { key: 'pill-power', x: COL[2], y: ROW.power, text: '→ idle' },
  { key: 'pill-stock', x: COL[4], y: ROW.stock, text: '→ parking' },
];
const L = (n) => NODES[n][0] - NODE_W / 2;
const R = (n) => NODES[n][0] + NODE_W / 2;
const T = (n) => NODES[n][1] - NODE_H / 2;
const B = (n) => NODES[n][1] + NODE_H / 2;
const flow = (a, b) => ({ key: `${a}>${b}`, d: `M${R(a)} ${NODES[a][1]} H${L(b) - 2}` });

export const EDGES = [
  // Hub: parking → idle, then one fork from idle into the three lanes.
  { key: 'parking>idle', d: `M80 ${T('parking')} V${B('idle') + 2}` },
  { key: 'spine-order', d: `M${R('idle')} ${ROW.power} H150 V${ROW.order} H${L('to_pick') - 2}`, label: ['order', 172, ROW.order - 8] },
  { key: 'spine-power', d: `M${R('idle')} ${ROW.power} H${L('to_charger') - 2}`, label: ['< 35%', 172, ROW.power - 8] },
  { key: 'spine-stock', d: `M${R('idle')} ${ROW.power} H150 V${ROW.stock} H${L('to_unload') - 2}`, label: ['pallet', 172, ROW.stock - 8] },
  // ORDER lane, with its two small local loops.
  flow('to_pick', 'picking'), flow('picking', 'to_pack'), flow('to_pack', 'packing'), flow('packing', 'to_dock'),
  { key: 'picking>to_pick', d: `M${COL[1]} ${T('picking')} V34 H${COL[0]} V${T('to_pick') - 2}`, label: ['next item', (COL[0] + COL[1]) / 2, 28] },
  { key: 'to_pack>queued_pack', d: `M${COL[2] - 12} ${B('to_pack')} V${T('queued_pack') - 2}` },
  { key: 'queued_pack>to_pack', d: `M${COL[2] + 12} ${T('queued_pack')} V${B('to_pack') + 2}`, label: ['desk busy', COL[2] + 64, 112] },
  { key: 'pill-order', d: `M${R('to_dock')} ${ROW.order} H${935 - PILL_W / 2 - 2}` },
  // POWER lane.
  flow('to_charger', 'charging'),
  { key: 'pill-power', d: `M${R('charging')} ${ROW.power} H${COL[2] - PILL_W / 2 - 2}` },
  // RESTOCK lane.
  flow('to_unload', 'loading'), flow('loading', 'to_shelf'), flow('to_shelf', 'restocking'),
  { key: 'pill-stock', d: `M${R('restocking')} ${ROW.stock} H${COL[4] - PILL_W / 2 - 2}` },
  // Battery below 20% in the middle of a job: any ORDER or RESTOCK state drops into to_charger.
  { key: 'bat-order', d: `M290 162 V${T('to_charger') - 2}`, dash: true, label: ['< 20%', 324, 184] },
  { key: 'bat-stock', d: `M290 326 V${B('to_charger') + 2}`, dash: true, label: ['< 20%', 324, 284] },
];
export const BANDS = [
  { name: 'ORDER', y: 22, h: 140 }, { name: 'POWER', y: 186, h: 48 }, { name: 'RESTOCK', y: 326, h: 48 },
];
const ORDER_STATES = new Set(['to_pick', 'picking', 'to_pack', 'queued_pack', 'packing', 'to_dock']);
const STOCK_STATES = new Set(['to_unload', 'loading', 'to_shelf', 'restocking']);
export const GROUP = {
  idle: 'rest', parking: 'rest', to_charger: 'power', charging: 'power',
  to_unload: 'stock', loading: 'stock', to_shelf: 'stock', restocking: 'stock',
};
export const WORK = new Set(['picking', 'packing', 'loading', 'restocking']);

// Which drawn line stands for the transition the robot just made.
export function edgeKey([from, to]) {
  if (to === 'to_charger') {
    if (ORDER_STATES.has(from)) return 'bat-order';
    if (STOCK_STATES.has(from)) return 'bat-stock';
    return 'spine-power';
  }
  if (to === 'to_pick' && (from === 'idle' || from === 'parking')) return 'spine-order';
  if (to === 'to_unload') return 'spine-stock';
  if (to === 'parking') return from === 'restocking' ? 'pill-stock' : 'pill-order';
  if (from === 'charging' && to === 'idle') return 'pill-power';
  return `${from}>${to}`;
}

export const DRAWN_KEYS = new Set([...EDGES.map((e) => e.key), ...PILLS.map((p) => p.key)]);

