import { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from './motion';

const CELLS_PER_SECOND = 7;

// Animates a planned trip one cell at a time. drive = { start, moves, fallback, arrived, optimal, k }.
export function useDrive() {
  const reduced = usePrefersReducedMotion();
  const [drive, setDrive] = useState(null);
  const total = drive?.moves.length ?? 0;
  const moving = Boolean(drive) && drive.k < total;

  useEffect(() => {
    if (!moving) return undefined;
    let raf; let last = performance.now(); let acc = 0;
    const tick = (now) => {
      acc += ((now - last) / 1000) * CELLS_PER_SECOND; last = now;
      const n = Math.floor(acc);
      if (n) { acc -= n; setDrive((d) => (d ? { ...d, k: Math.min(d.moves.length, d.k + n) } : d)); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [moving]);

  const start = (trip) => setDrive({ ...trip, k: reduced ? trip.moves.length : 0 });
  return { drive, moving, start, clear: () => setDrive(null) };
}
