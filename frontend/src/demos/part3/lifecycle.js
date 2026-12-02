// One robot walking through the 14-state lifecycle, with the battery rules of simulator._battery_rules.
// Durations follow the backend (PICK_TICKS 1, PACK_TICKS 3, LOAD_TICKS 2, SHELVE_TICKS 2, CHARGE_RATE 5);
// travel legs are a few ticks long and drain a little faster than MOVE_COST so the thresholds come up quickly.
import { CRITICAL_BATTERY, DISPATCH_MIN_BATTERY, LOW_BATTERY } from './engine';

export const STATES = ['idle', 'parking', 'to_pick', 'picking', 'to_pack', 'queued_pack', 'packing', 'to_dock',
  'to_charger', 'charging', 'to_unload', 'loading', 'to_shelf', 'restocking'];

export const TRAVEL = new Set(['parking', 'to_pick', 'to_pack', 'to_dock', 'to_charger', 'to_unload', 'to_shelf']);
const COST = { travel: 2.4, work: 1.2, wait: 0.3 };
export const CHARGE_RATE = 5;

const JOBS = {
  order: [['to_pick', 3], ['picking', 1], ['to_pick', 2], ['picking', 1], ['to_pack', 3], ['queued_pack', 2], ['to_pack', 1], ['packing', 3], ['to_dock', 3]],
  pallet: [['to_unload', 3], ['loading', 2], ['to_shelf', 3], ['restocking', 2]],
};
const JOB_CYCLE = ['order', 'pallet', 'order'];

export function initialLife(battery = 58) {
  return { tick: 0, status: 'idle', left: 1, job: null, step: 0, jobs: 0, battery, carrying: false,
    chargeAfter: false, critical: false, edge: null, events: [] };
}

const log = (s, text, tone = 'info') => { s.events = [{ tick: s.tick, text, tone }, ...s.events].slice(0, 6); };

function go(s, status, left) {
  s.status = status;
  s.left = left;
}

function finishJob(s) {
  log(s, s.job === 'order' ? 'delivered' : 'stock shelved', 'good');
  s.job = null;
  s.carrying = false;
  if (s.chargeAfter) {
    log(s, 'charge after task', 'warn');
    go(s, 'to_charger', 3);
  } else {
    go(s, 'parking', 2);
  }
}

// The battery rules, in the same order as _battery_rules.
function batteryRules(s) {
  if (s.status === 'to_charger' || s.status === 'charging') return;
  if ((s.status === 'idle' || s.status === 'parking') && s.battery < DISPATCH_MIN_BATTERY) {
    log(s, `< ${DISPATCH_MIN_BATTERY}%: to charger`, 'warn');
    go(s, 'to_charger', 3);
    return;
  }
  if (s.battery >= LOW_BATTERY || s.chargeAfter) return;
  if (s.carrying) {
    s.chargeAfter = true;
    log(s, `< ${LOW_BATTERY}%: finish, then charge`, 'warn');
    return;
  }
  if (s.job) {
    log(s, s.job === 'order' ? 'order handed back' : 'pallet released', 'bad');
    s.job = null;
  }
  log(s, `< ${LOW_BATTERY}%: to charger`, 'bad');
  go(s, 'to_charger', 3);
}

export function stepLife(prev) {
  const s = { ...prev, tick: prev.tick + 1 };
  const before = s.status;
  if (s.status === 'charging') {
    s.battery = Math.min(100, s.battery + CHARGE_RATE);
    if (s.battery >= 100) {
      s.chargeAfter = false;
      log(s, 'fully charged', 'good');
      go(s, 'idle', 1);
    }
  } else if (s.status === 'idle') {
    if (s.battery >= DISPATCH_MIN_BATTERY) {
      s.job = JOB_CYCLE[s.jobs % JOB_CYCLE.length];
      s.jobs += 1;
      s.step = 0;
      log(s, s.job === 'order' ? 'order assigned' : 'pallet assigned');
      go(s, ...JOBS[s.job][0]);
    }
  } else {
    const kind = TRAVEL.has(s.status) ? 'travel' : s.status === 'queued_pack' ? 'wait' : 'work';
    s.battery = Math.max(0, s.battery - COST[kind]);
    s.left -= 1;
    if (s.left <= 0) {
      if (s.status === 'to_charger') go(s, 'charging', Infinity);
      else if (s.status === 'parking') go(s, 'idle', 1);
      else if (s.job) {
        if (s.status === 'picking' || s.status === 'loading') s.carrying = true;
        s.step += 1;
        if (s.step >= JOBS[s.job].length) finishJob(s);
        else go(s, ...JOBS[s.job][s.step]);
      }
    }
  }
  batteryRules(s);
  const critical = s.battery < CRITICAL_BATTERY;
  if (critical && !s.critical) log(s, `< ${CRITICAL_BATTERY}%: top priority`, 'bad');
  s.critical = critical;
  s.edge = s.status !== before ? [before, s.status] : prev.edge;
  return s;
}

export function drain(prev, amount = 15) {
  const s = { ...prev, battery: Math.max(0, prev.battery - amount) };
  log(s, `drain −${amount}%`);
  return s;
}
