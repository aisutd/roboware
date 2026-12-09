import '../demos/demo.css';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { PRESENTATIONS } from '../lib/presentations';

// Each demo is its own chunk. Opening any part preloads all six, so switching parts (keys 1–6) is instant.
const LOADERS = {
  1: () => import('../demos/Part1Demo'),
  2: () => import('../demos/Part2Demo'),
  3: () => import('../demos/Part3Demo'),
  4: () => import('../demos/Part4Demo'),
  5: () => import('../demos/Part5Demo'),
  6: () => import('../demos/Part6Demo'),
};
const DEMOS = Object.fromEntries(Object.entries(LOADERS).map(([part, load]) => [part, lazy(load)]));
let preloaded = false;
const preloadAll = () => {
  if (preloaded) return;
  preloaded = true;
  Object.values(LOADERS).forEach((load) => load().catch(() => { preloaded = false; }));
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const NO_ZOOM = { s: 1, x: 0, y: 0 };
const DRAG_THRESHOLD = 4;
// Where a left-drag keeps its own meaning instead of panning the zoomed page: controls, the Part 1 floor
// editor, the Part 5 Layout Studio grid, the Part 6 camera demo and maps that pan themselves.
const OWN_DRAG = 'button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="tab"], [role="slider"], '
  + '.p1-svg, .p5-grid, .p6-cam-view, .map-pan, [data-own-drag]';

// Mouse-wheel zoom for a presentation page: the point under the pointer stays put, so you can zoom straight
// into any part of the slide. Middle-button drag pans while zoomed. Widgets that zoom with the wheel themselves
// (maps, the camera demo) keep their own wheel; Ctrl+wheel is left to the browser.
function useStageZoom() {
  const stageRef = useRef(null);
  const contentRef = useRef(null);
  const zoomRef = useRef(NO_ZOOM);
  const [zoom, setZoom] = useState(NO_ZOOM);
  const [panning, setPanning] = useState(false);

  const apply = useCallback((next) => {
    const content = contentRef.current;
    const w = content?.offsetWidth ?? 0;
    const h = content?.offsetHeight ?? 0;
    const s = clamp(next.s, MIN_ZOOM, MAX_ZOOM);
    const z = s === 1 ? NO_ZOOM : { s, x: clamp(next.x, w - w * s, 0), y: clamp(next.y, h - h * s, 0) };
    zoomRef.current = z;
    setZoom(z);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const onWheel = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.deltaY === 0) return;
      event.preventDefault();
      const box = stage.getBoundingClientRect();
      const px = event.clientX - box.left + stage.scrollLeft;
      const py = event.clientY - box.top + stage.scrollTop;
      const prev = zoomRef.current;
      const s = clamp(prev.s * Math.exp(-event.deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM);
      if (s === prev.s) return;
      apply({ s, x: px - (px - prev.x) * (s / prev.s), y: py - (py - prev.y) * (s / prev.s) });
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [apply]);

  // While zoomed, drag the page around: left button anywhere except on controls and widgets that drag on their
  // own, or the middle button anywhere. A left press only becomes a pan once it moves a few pixels, so plain
  // clicks still click; the click that ends a pan is swallowed.
  const onPointerDown = (event) => {
    if (zoomRef.current.s === 1) return;
    const middle = event.button === 1;
    if (!middle && (event.button !== 0 || event.target.closest?.(OWN_DRAG))) return;
    if (middle) event.preventDefault();
    const start = { x: event.clientX, y: event.clientY, from: zoomRef.current };
    let moving = middle;
    if (middle) setPanning(true);
    const move = (e) => {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moving) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        moving = true;
        setPanning(true);
        window.getSelection?.()?.removeAllRanges();
      }
      apply({ ...start.from, x: start.from.x + dx, y: start.from.y + dy });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (!moving) return;
      setPanning(false);
      const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return { stageRef, contentRef, zoom, panning, onPointerDown, reset: () => apply(NO_ZOOM) };
}

function DemoPage({ p }) {
  const Demo = DEMOS[p.part];
  const { stageRef, contentRef, zoom, panning, onPointerDown, reset } = useStageZoom();
  const zoomed = zoom.s > 1;
  return (
    <div className="demo-page">
      <header className="demo-head">
        <span className="demo-part">{p.part}</span>
        <div className="demo-head-copy">
          <span className="demo-role">{p.role}</span>
          <h1 className="demo-title">{p.title}</h1>
        </div>
        <span className="demo-keys" aria-hidden="true">keys <b>1</b>–<b>6</b> switch parts · <b>H</b> home · wheel to zoom</span>
      </header>
      <div ref={stageRef} className={`demo-stage${zoomed ? ' is-zoomed' : ''}${panning ? ' is-panning' : ''}`} onPointerDown={onPointerDown}
        onAuxClick={(e) => { if (e.button === 1) e.preventDefault(); }}>
        <div ref={contentRef} className="demo-zoom" style={zoomed ? { transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` } : undefined}>
          <Suspense fallback={<div className="demo-loading">Loading demo…</div>}>
            <Demo />
          </Suspense>
        </div>
      </div>
      {zoomed && (
        <button type="button" className="demo-zoom-chip" onClick={reset} title="Back to 100%">
          {Math.round(zoom.s * 100)}% <span>· reset</span>
        </button>
      )}
    </div>
  );
}

// A presentation's live demo: a small header (part number, speaker role, title) over a full-size stage.
// Keyed by the part, so switching parts plays the enter transition and starts at 100% zoom.
export function DemoView({ view }) {
  const p = PRESENTATIONS.find((x) => x.id === view) ?? PRESENTATIONS[0];
  useEffect(preloadAll, []);
  return (
    <div className="demo-view">
      <DemoPage key={p.id} p={p} />
    </div>
  );
}
