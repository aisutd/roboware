import { TICK_SECONDS } from './pixelArt';

// One place for how numbers read on screen, so the same metric looks the same everywhere.
// The simulation counts in ticks (one tick = TICK_SECONDS of warehouse time); people read seconds and minutes.

const EMPTY = '—';
const missing = (v) => v === null || v === undefined || !Number.isFinite(v);
const grouped = new Intl.NumberFormat('en-US');

export function formatCount(v) {
  return missing(v) ? EMPTY : grouped.format(Math.round(v));
}

// Up to `digits` decimals, dropping trailing zeros: 40.84 → "40.8", 3 → "3".
export function formatDecimal(v, digits = 1) {
  return missing(v) ? EMPTY : new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(v);
}

export const ticksToSeconds = (ticks) => ticks * TICK_SECONDS;

// Ticks as warehouse time: "28 s", "1 min 20 s", "20 min", "1 h 5 min".
export function formatDuration(ticks) {
  if (missing(ticks)) return EMPTY;
  const total = Math.round(ticksToSeconds(ticks));
  if (total < 60) return `${total} s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours) return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

// Short clock form for chart axes: "0:00", "3:20", "1:05:00".
export function formatClock(ticks) {
  if (missing(ticks)) return EMPTY;
  const total = Math.round(ticksToSeconds(ticks));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// The backend reports throughput per 100 ticks; on screen it reads as orders per minute.
export const perMinute = (per100Ticks) => (per100Ticks / (100 * TICK_SECONDS)) * 60;

export function formatRate(per100Ticks) {
  if (missing(per100Ticks)) return EMPTY;
  const v = perMinute(per100Ticks);
  return `${formatDecimal(v, Math.abs(v) < 1 ? 2 : 1)} / min`;
}

// A 0–1 share as a percentage: 0.117 → "11.7%", tiny but non-zero → "<0.1%".
export function formatPercent(fraction) {
  if (missing(fraction)) return EMPTY;
  const pct = fraction * 100;
  if (pct > 0 && pct < 0.1) return '<0.1%';
  return `${formatDecimal(pct, 1)}%`;
}

// How each session summary metric (backend `summary` keys) is shown.
const METRIC_FORMATS = {
  ticks: formatDuration,
  avg_cycle_time: formatDuration,
  p50_cycle_time: formatDuration,
  p95_cycle_time: formatDuration,
  throughput_per_100: formatRate,
  fallback_share: formatPercent,
  q_step_share: formatPercent,
  steps_per_delivery: (v) => formatDecimal(v, 1),
  avg_extra_steps_per_leg: (v) => formatDecimal(v, 2),
};

export function formatMetric(key, value) {
  if (typeof value === 'string') return value;
  return (METRIC_FORMATS[key] ?? formatCount)(value);
}

// Session start time, compact: "Nov 4, 9:28 PM" (the year only when it isn't this year).
export function formatWhen(iso) {
  if (!iso) return EMPTY;
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit' });
}
