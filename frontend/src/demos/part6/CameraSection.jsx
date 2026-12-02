import { memo, useEffect, useRef, useState } from 'react';
import { RobotPet } from '../../components/RobotPet';
import { CHARGER_SPRITE, DOCK_SPRITE, PACKING_SPRITE, RACK_SPRITES } from '../../lib/floorArt';
import { ROBOT_COLORS } from '../../lib/pet';
import { fitScale, toBoard, zoomAbout } from './helpers';

// Same geometry and zoom levels as WarehouseMapCanvas.
const CELL = 56;
const PITCH = 60;
const ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4];
const FLOOR = [
  'C....RR....C',
  '.RRR.RR.RRR.',
  '.RRR....RRR.',
  '............',
  '.RRR.RR.RRR.',
  '.RRR.RR.RRR.',
  '............',
  'DD..PPPP..DD',
];
const BOARD = { w: FLOOR[0].length * PITCH - (PITCH - CELL), h: FLOOR.length * PITCH - (PITCH - CELL) };
const ROBOTS = [
  { id: 'R1', x: 4, y: 3, status: 'to_pick', heading: 0 },
  { id: 'R2', x: 7, y: 6, status: 'to_pack', heading: 90, package_id: 'P1' },
  { id: 'R3', x: 0, y: 0, status: 'charging' },
  { id: 'R4', x: 8, y: 2, status: 'picking' },
].map((r, i) => ({ battery: 80, color: ROBOT_COLORS[i], ...r }));
const SIDE_PANEL = { top: 0, right: 0, bottom: 0, left: 230 };
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const spriteFor = (ch, x, y) => ({ R: RACK_SPRITES[(x * 3 + y) % 3], P: PACKING_SPRITE, D: DOCK_SPRITE, C: CHARGER_SPRITE })[ch];
const TILE = { '.': 'aisle', R: 'rack', P: 'pack', D: 'dock', C: 'charger' };
const f = (n) => (Math.abs(n) < 0.05 ? '0' : n.toFixed(0));

const Floor = memo(function Floor() {
  return (
    <>
      {FLOOR.flatMap((row, y) => [...row].map((ch, x) => {
        const sprite = spriteFor(ch, x, y);
        return (
          <div key={`${x},${y}`} className={`p6-tile p6-tile-${TILE[ch]}`} style={{ left: x * PITCH, top: y * PITCH }}>
            {sprite && (
              <svg viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
                {sprite.map((l, i) => <path key={i} d={l.d} fill={l.fill} className={l.className} />)}
              </svg>
            )}
          </div>
        );
      }))}
      {ROBOTS.map((r) => (
        <div key={r.id} className="p6-map-bot" style={{ left: r.x * PITCH + 6, top: r.y * PITCH + 4 }}>
          <RobotPet robot={r} tick={0} />
        </div>
      ))}
    </>
  );
});

export function CameraSection() {
  const viewRef = useRef(null);
  const [view, setView] = useState({ w: 700, h: 440 });
  const [step, setStep] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [pointer, setPointer] = useState(null); // px from the viewport centre
  const [mode, setMode] = useState('pointer'); // 'pointer' | 'centre'
  const [panel, setPanel] = useState(false);
  const [last, setLast] = useState(null); // the last zoom: { a, t, t2, r, pin }
  const drag = useRef(null);
  const wheelAt = useRef(0);

  const inset = panel ? SIDE_PANEL : NONE;
  const base = { x: (inset.left - inset.right) / 2, y: (inset.top - inset.bottom) / 2 };
  const fit = fitScale(view, BOARD, inset);
  const zoom = ZOOM_STEPS[step];
  const s = fit * zoom;
  const t = { x: pan.x + base.x, y: pan.y + base.y };

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoomTo = (next, anchor) => {
    const n = Math.max(0, Math.min(ZOOM_STEPS.length - 1, next));
    if (n === step) return;
    const a = mode === 'pointer' && anchor ? anchor : { x: 0, y: 0 };
    const r = ZOOM_STEPS[n] / zoom;
    const pin = toBoard(anchor ?? { x: 0, y: 0 }, t, s);
    const t2 = n === 0 ? base : zoomAbout(t, a, r);
    setLast({ a, t, t2, r, pin, anchor: anchor ?? { x: 0, y: 0 } });
    setPan({ x: t2.x - base.x, y: t2.y - base.y });
    setStep(n);
  };
  const zoomRef = useRef(null);

  const local = (e) => {
    const box = viewRef.current.getBoundingClientRect();
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 };
  };

  useEffect(() => {
    const el = viewRef.current;
    const onWheel = (e) => {
      e.preventDefault();
      const now = performance.now();
      if (now - wheelAt.current < 110 || Math.abs(e.deltaY) < 1) return;
      wheelAt.current = now;
      const box = el.getBoundingClientRect();
      const a = { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 };
      zoomRef.current?.(e.deltaY < 0 ? 'in' : 'out', a);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const stepBy = (dir, a) => zoomTo(step + dir, a);
  // The wheel handler calls through a ref with 'in' / 'out', so it always sees the latest step.
  useEffect(() => {
    zoomRef.current = (dir, a) => {
      if (dir === 'in') stepBy(1, a);
      else if (dir === 'out') stepBy(-1, a);
    };
  });

  const onDown = (e) => { drag.current = { p: local(e), pan }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => {
    const p = local(e);
    setPointer(p);
    if (drag.current && step > 0) setPan({ x: drag.current.pan.x + p.x - drag.current.p.x, y: drag.current.pan.y + p.y - drag.current.p.y });
  };
  const onUp = () => { drag.current = null; };
  const togglePanel = () => { setPanel((v) => !v); setStep(0); setPan({ x: 0, y: 0 }); setLast(null); };

  const under = pointer ? toBoard(pointer, t, s) : null;
  const cellOf = (b) => b && [Math.floor((b.x + BOARD.w / 2) / PITCH), Math.floor((b.y + BOARD.h / 2) / PITCH)];
  const cell = cellOf(under);
  const inside = cell && cell[0] >= 0 && cell[1] >= 0 && cell[0] < FLOOR[0].length && cell[1] < FLOOR.length;
  const pinScreen = last ? { x: t.x + s * last.pin.x, y: t.y + s * last.pin.y } : null;
  const drift = last && pinScreen ? Math.hypot(pinScreen.x - last.anchor.x, pinScreen.y - last.anchor.y) : 0;

  return (
    <div className="p6-camera">
      <div className="p6-cam-view" ref={viewRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => { setPointer(null); onUp(); }}>
        <div className="p6-cam-board" style={{ width: BOARD.w, height: BOARD.h, marginLeft: -BOARD.w / 2, marginTop: -BOARD.h / 2, transform: `translate(${t.x}px, ${t.y}px) scale(${s})` }}>
          <Floor />
          {last && <div className="p6-pin" style={{ left: last.pin.x + BOARD.w / 2, top: last.pin.y + BOARD.h / 2, '--s': 1 / s }} />}
        </div>
        {panel && <div className="p6-cam-panel" style={{ width: SIDE_PANEL.left }}><span>panel</span><small>inset.left = {SIDE_PANEL.left}</small></div>}
        {pointer && (
          <div className="p6-cross" style={{ left: `calc(50% + ${pointer.x}px)`, top: `calc(50% + ${pointer.y}px)` }}>
            <i className="h" /><i className="v" />
            {inside && <span className="p6-cross-tag">cell {cell[0]},{cell[1]}</span>}
          </div>
        )}
        <div className="p6-cam-zoom">{Math.round(zoom * 100)}%</div>
        <div className="p6-cam-hint">wheel to zoom · drag to pan</div>
      </div>

      <div className="p6-cam-side">
        <div className="demo-card">
          <div className="demo-label">zoom about</div>
          <div className="demo-controls">
            <button type="button" className="px-btn px-small px-toggle" aria-pressed={mode === 'pointer'} onClick={() => setMode('pointer')}><span className="px-led" />pointer</button>
            <button type="button" className="px-btn px-small px-toggle" aria-pressed={mode === 'centre'} onClick={() => setMode('centre')}><span className="px-led" />centre</button>
          </div>
          <div className="demo-controls p6-cam-buttons">
            <button type="button" className="px-btn px-small" onClick={() => stepBy(-1)}>−</button>
            <button type="button" className="px-btn px-small" onClick={() => stepBy(1)}>+</button>
            <button type="button" className="px-btn px-small" onClick={() => { setStep(0); setPan({ x: 0, y: 0 }); setLast(null); }}>fit</button>
            <button type="button" className="px-btn px-small px-toggle" aria-pressed={panel} onClick={togglePanel}><span className="px-led" />side panel</button>
          </div>
        </div>

        <div className="demo-card p6-eq">
          <div className="p6-eq-main">t′ = a − r(a − t)</div>
          <div className="p6-eq-rows">
            <span>a</span><b>{last ? `${f(last.a.x)}, ${f(last.a.y)}` : '—'}</b>
            <span>r</span><b>{last ? last.r.toFixed(2) : '—'}</b>
            <span>t</span><b>{last ? `${f(last.t.x)}, ${f(last.t.y)}` : '—'}</b>
            <span>t′</span><b className="p6-amber">{last ? `${f(last.t2.x)}, ${f(last.t2.y)}` : '—'}</b>
          </div>
          <div className={`p6-drift ${last ? (drift < 1.5 ? 'is-ok' : 'is-bad') : ''}`}>
            <span>point drift</span><b>{last ? `${drift.toFixed(1)} px` : '—'}</b>
          </div>
        </div>

        <div className="demo-card p6-eq">
          <div className="p6-eq-main p6-eq-small">fit = min((W − inset − 24) / w, …)</div>
          <div className="p6-eq-rows">
            <span>W×H</span><b>{view.w}×{view.h}</b>
            <span>w×h</span><b>{BOARD.w}×{BOARD.h}</b>
            <span>fit</span><b className="p6-amber">{fit.toFixed(3)}</b>
            <span>scale</span><b>{s.toFixed(3)}</b>
          </div>
        </div>
      </div>
    </div>
  );
}
