// Rolling stream rates from arrival samples ({ t: ms, tick, bytes }).
export function measureRates(samples, now, windowMs = 1000) {
  const recent = samples.filter((s) => now - s.t <= windowMs);
  if (!recent.length) return { fps: 0, tps: 0, bytesPerFrame: 0, bytesPerSec: 0 };
  const bytes = recent.reduce((sum, s) => sum + s.bytes, 0);
  const seconds = windowMs / 1000;
  // Ticks advanced across the window: compare with the last sample before it when there is one.
  const before = samples.filter((s) => now - s.t > windowMs).at(-1);
  const first = before ?? recent[0];
  const last = recent[recent.length - 1];
  const span = before ? seconds : Math.max((last.t - first.t) / 1000, 1e-3);
  const tps = recent.length > 1 || before ? Math.max(0, last.tick - first.tick) / span : 0;
  return { fps: recent.length / seconds, tps, bytesPerFrame: bytes / recent.length, bytesPerSec: bytes / seconds };
}

export function formatBytes(n) {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(n >= 10240 ? 0 : 1)} KB`;
  return `${Math.round(n)} B`;
}
