// Pure helpers for the Part 5 stream demo: label messages, spot changed state slices, drop frames on purpose.

// The state slices the demo watches, in display order, with a short summary for each tile.
export const SLICES = [
  { key: 'tick', label: 'tick', summary: (v) => v },
  { key: 'robots', label: 'robots', summary: (v) => v.length },
  { key: 'orders', label: 'orders', summary: (v) => v.filter((o) => o.status !== 'delivered' && o.status !== 'failed').length },
  { key: 'stock', label: 'stock', summary: (v) => Object.values(v).reduce((sum, n) => sum + (Number(n) || 0), 0) },
  { key: 'stats', label: 'stats', summary: (v) => (v ? v.delivered ?? 0 : '–') },
  { key: 'recentEvents', label: 'recentEvents', summary: (v) => v.length, cap: 50 },
  { key: 'metricSamples', label: 'metricSamples', summary: (v) => v.length, cap: 100 },
  { key: 'robotCheers', label: 'robotCheers', summary: (v) => Object.keys(v).length },
  { key: 'robotChatter', label: 'robotChatter', summary: (v) => Object.keys(v).length },
  { key: 'robotTrails', label: 'robotTrails', summary: (v) => Object.values(v).reduce((sum, t) => sum + t.length, 0) },
  { key: 'shipments', label: 'shipments', summary: (v) => v.length },
  { key: 'layout', label: 'layout', summary: (v) => (v ? `${v.width}×${v.height}` : '–') },
];

// Which slices got a new reference (a primitive counts when its value changed).
export function changedSlices(prev, next) {
  return SLICES.filter(({ key }) => prev[key] !== next[key]).map(({ key }) => key);
}

// A short chip for one stream message.
export function messageChip(message) {
  const type = message?.type ?? 'unknown';
  if (type === 'frame' || type === 'snapshot') {
    const events = message.events?.length ?? 0;
    return { type, label: `t${message.tick ?? 0}`, events };
  }
  return { type, label: type, events: 0 };
}

// Deterministic packet loss for the demo: in 'lossy' mode two frames out of three are dropped.
// Snapshots and connection messages always get through (only full-picture frames are droppable).
export function shouldDrop(message, seq, mode) {
  if (mode !== 'lossy' || message?.type !== 'frame') return false;
  return seq % 3 !== 0;
}

// Messages per second over the last `windowMs` of arrival times (oldest first).
export function ratePerSecond(times, now, windowMs = 2000) {
  const recent = times.filter((t) => now - t <= windowMs);
  return recent.length ? Math.round((recent.length * 1000) / windowMs) : 0;
}

// Replay a stretch of messages from a saved state through a reducer (purity check).
export function replay(reducer, base, messages) {
  return messages.reduce(reducer, base);
}

// Points for a small sparkline (SVG polyline) from metric samples.
export function sparkPoints(samples, field, width, height) {
  if (samples.length < 2) return '';
  const values = samples.map((s) => Number(s[field]) || 0);
  const max = Math.max(1, ...values);
  const step = width / (values.length - 1);
  return values.map((v, i) => `${(i * step).toFixed(1)},${(height - (v / max) * height).toFixed(1)}`).join(' ');
}

// A short fingerprint of a string (FNV-1a, 32 bit) for showing "same state" at a glance.
export function digest(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
