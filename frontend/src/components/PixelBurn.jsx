import { useEffect, useRef } from 'react';

const TILE = 26; // px per pixel block
const BAND = 90; // px behind the wavefront where blocks burn and shrink away
const NOISE = 70; // px of jitter on each block's distance, so the edge is jagged, not a clean circle

// Hash-based jitter (no Math.random): the same blocks burn in the same order every time.
const jitter = (x, y) => {
  const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return h - Math.floor(h);
};

// A full-screen canvas of dark pixel blocks that burns away from (originX, originY): each block flashes
// orange → yellow, shrinks and disappears as a jagged wavefront passes, with a glowing shockwave ring at the
// edge. Calls onDone when the screen is clear.
export function PixelBurn({ originX, originY, duration = 900, onDone }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const cols = Math.ceil(w / TILE);
    const rows = Math.ceil(h / TILE);
    const tiles = [];
    let far = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = c * TILE + TILE / 2;
        const cy = r * TILE + TILE / 2;
        const d = Math.hypot(cx - originX, cy - originY) + jitter(c, r) * NOISE;
        far = Math.max(far, d);
        tiles.push({ x: c * TILE, y: r * TILE, d });
      }
    }
    const end = far + BAND;
    const start = performance.now();
    let frame;
    const draw = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const front = end * (t * t * (3 - 2 * t)); // smoothstep: slow start, fast middle, soft finish
      ctx.clearRect(0, 0, w, h);
      for (const tile of tiles) {
        const behind = front - tile.d;
        if (behind < 0) {
          ctx.fillStyle = '#05030a';
          ctx.fillRect(tile.x, tile.y, TILE, TILE);
        } else if (behind < BAND) {
          const k = behind / BAND; // 0 → just hit, 1 → gone
          const size = TILE * (1 - k);
          ctx.fillStyle = k < 0.35 ? '#ff7a2a' : k < 0.7 ? '#ffc040' : '#fff3c4';
          ctx.fillRect(tile.x + (TILE - size) / 2, tile.y + (TILE - size) / 2, size, size);
        }
      }
      // The shockwave ring riding the front.
      if (t < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(originX, originY, Math.max(0, front - BAND * 0.4), 0, Math.PI * 2);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(55, 210, 122, 0.9)';
        ctx.shadowColor = '#37d27a';
        ctx.shadowBlur = 24;
        ctx.stroke();
        ctx.restore();
        frame = requestAnimationFrame(draw);
      } else {
        onDone?.();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
    // Runs once per reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <canvas ref={ref} className="opening-burn" aria-hidden="true" />;
}
