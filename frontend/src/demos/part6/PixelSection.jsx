import { useEffect, useState } from 'react';
import { UI_ICONS } from '../../lib/pixelArt';
import { DOCK_SPRITE, PACKING_SPRITE, RACK_SPRITES } from '../../lib/floorArt';
import { BOT_SILHOUETTE } from '../../lib/pet';
import { spriteGrid } from './helpers';

const AMBER = '#f0c06a';
// The silhouette is drawn one row up (antenna at y = -1); shift it back so the grid starts at 0.
const SILHOUETTE = BOT_SILHOUETTE.replace(/M(\d+) (-?\d+)/g, (_, x, y) => `M${x} ${Number(y) + 1}`);

const SPRITES = [
  { key: 'robot', label: 'UI_ICONS.robot', file: 'pixelArt.js', layers: [{ fill: AMBER, d: UI_ICONS.robot }] },
  { key: 'truck', label: 'UI_ICONS.truck', file: 'pixelArt.js', layers: [{ fill: '#7fd8a6', d: UI_ICONS.truck }] },
  { key: 'brain', label: 'UI_ICONS.brain', file: 'pixelArt.js', layers: [{ fill: '#8eafe4', d: UI_ICONS.brain }] },
  { key: 'droid', label: 'BOT_SILHOUETTE', file: 'pet.js', layers: [{ fill: '#ff8f8f', d: SILHOUETTE }] },
  { key: 'dock', label: 'DOCK_SPRITE', file: 'floorArt.js', layers: DOCK_SPRITE, letters: 'GLHWX' },
  { key: 'rack', label: 'RACK_SPRITES[0]', file: 'floorArt.js', layers: RACK_SPRITES[0], letters: 'FSABTD' },
  { key: 'packing', label: 'PACKING_SPRITE', file: 'floorArt.js', layers: PACKING_SPRITE, letters: 'LKTBR' },
].map((s) => ({ ...s, grid: spriteGrid(s.layers, s.letters) }));
const RUN_MS = 3200; // one sprite assembles in about this long, whatever its size
const HOLD_MS = 2600; // then it stays finished before the next one starts (auto mode)

// Text in a sprite colour, lifted so very dark layers stay readable on the dark panel.
const ink = (fill) => `color-mix(in srgb, ${fill} 72%, #e7ecf2)`;
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function PixelSection() {
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0); // bumps to replay
  const [count, setCount] = useState(() => (reducedMotion() ? Infinity : 0));
  const [auto, setAuto] = useState(true);
  const sprite = SPRITES[index];
  const { grid } = sprite;
  const total = grid.cells.length;
  const shown = Math.min(count, total);
  const done = shown >= total;

  // Reveal one cell per step; then (in auto mode) move on to the next sprite.
  useEffect(() => {
    if (reducedMotion()) return undefined;
    let n = 0;
    const step = Math.max(12, RUN_MS / total);
    const timer = setInterval(() => {
      n += 1;
      setCount(n);
      if (n >= total) clearInterval(timer);
    }, step);
    return () => clearInterval(timer);
  }, [index, run, total]);

  useEffect(() => {
    if (!auto || !done) return undefined;
    const timer = setTimeout(() => { setCount(reducedMotion() ? Infinity : 0); setIndex((i) => (i + 1) % SPRITES.length); }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [auto, done]);

  const go = (i) => { setCount(reducedMotion() ? Infinity : 0); setIndex((i + SPRITES.length) % SPRITES.length); setRun((r) => r + 1); };
  const current = grid.cells[shown - 1];
  const visible = grid.cells.slice(0, shown);
  const path = visible.map((c) => c.chunk).join('');
  const palette = sprite.layers.map((l, i) => ({ fill: l.fill, letter: (sprite.letters ?? 'B')[i] })).filter((p) => p.letter && p.letter !== '-');
  // Per layer: the d string so far (same as the final layer path once every cell is in).
  const layerPaths = sprite.layers.map((_, i) => visible.filter((c) => c.layer === i).map((c) => c.chunk).join(''));
  const charsTotal = grid.cells.reduce((n, c) => n + c.chunk.length, 0);

  return (
    <div className="p6-pixel">
      <div className="p6-pixel-picker demo-controls">
        {SPRITES.map((s, i) => (
          <button key={s.key} type="button" className="px-btn px-small px-toggle" aria-pressed={i === index} onClick={() => go(i)}>
            <svg className="px-icon" viewBox={`0 0 ${s.grid.w} ${s.grid.h}`} shapeRendering="crispEdges" aria-hidden="true">
              {s.layers.map((l) => <path key={l.fill + l.d.length} d={l.d} fill={s.layers.length > 1 ? l.fill : 'currentColor'} />)}
            </svg>
            {s.key}
          </button>
        ))}
        <span className="p6-spacer" />
        <button type="button" className="px-btn px-small" onClick={() => go(index)}>replay</button>
        <button type="button" className="px-btn px-small px-toggle" aria-pressed={auto} onClick={() => setAuto((a) => !a)}><span className="px-led" />auto</button>
      </div>

      <div className="p6-pixel-main">
        <div className="demo-card p6-rows">
          <div className="demo-label">{sprite.file} · text rows</div>
          <pre className="p6-rows-text" style={{ '--w': grid.w }}>
            {grid.rows.map((row, y) => (
              <div key={y} className={`p6-row ${current && current.y === y && !done ? 'is-reading' : ''}`}>
                {[...row].map((ch, x) => {
                  const cell = ch !== '.';
                  const read = current && (y < current.y || (y === current.y && x <= current.x));
                  const fill = cell ? sprite.layers[(sprite.letters ?? 'B').indexOf(ch)]?.fill : undefined;
                  return (
                    <span key={x} className={`p6-ch ${read ? 'is-read' : ''} ${current && current.x === x && current.y === y && !done ? 'is-cursor' : ''}`}
                      style={cell && read ? { color: ink(fill) } : undefined}>{ch}</span>
                  );
                })}
              </div>
            ))}
          </pre>
          <div className="p6-legend">
            {palette.map((p) => <span key={p.letter} className="p6-chip"><i style={{ background: p.fill }} />{p.letter}</span>)}
            <span className="p6-chip"><i className="p6-empty" />. empty</span>
          </div>
        </div>

        <div className="p6-arrow" aria-hidden="true">
          <svg viewBox="0 0 7 7" shapeRendering="crispEdges"><path d={UI_ICONS.chevron} /></svg>
          <span>pixelPath()</span>
        </div>

        <div className="demo-card p6-canvas">
          <div className="demo-label">SVG · one square per cell</div>
          <svg className="p6-grid" viewBox={`-0.5 -0.5 ${grid.w + 1} ${grid.h + 1}`} shapeRendering="crispEdges" aria-label={`${sprite.label} being drawn`}>
            {grid.rows.map((row, y) => [...row].map((_, x) => <rect key={`${x},${y}`} className="p6-grid-cell" x={x + 0.04} y={y + 0.04} width="0.92" height="0.92" />))}
            {sprite.layers.map((l, i) => <path key={i} d={layerPaths[i]} fill={l.fill} />)}
            {visible.length > 0 && !done && <rect className="p6-grid-pop" key={shown} x={current.x} y={current.y} width="1" height="1" fill="#fff" />}
            {current && !done && <rect className="p6-grid-cursor" x={current.x - 0.08} y={current.y - 0.08} width="1.16" height="1.16" />}
          </svg>
          <div className="p6-stats">
            <span><b>{shown}</b>/{total} cells</span>
            <span><b>{grid.w}×{grid.h}</b> grid</span>
            <span><b>{sprite.layers.length}</b> {sprite.layers.length > 1 ? 'colours' : 'colour'}</span>
          </div>
        </div>

        <div className="demo-card p6-scales">
          <div className="demo-label">same path, any size</div>
          {[1, 2, 4, 8].map((s) => (
            <div key={s} className="p6-scale">
              <svg viewBox={`0 0 ${grid.w} ${grid.h}`} width={grid.w * s} height={grid.h * s} shapeRendering="crispEdges" aria-hidden="true">
                {sprite.layers.map((l, i) => <path key={i} d={layerPaths[i]} fill={l.fill} />)}
              </svg>
              <span>{s}×</span>
            </div>
          ))}
        </div>
      </div>

      <div className="demo-card p6-path">
        <div className="demo-label">d = <span className="p6-path-len">{path.length}</span> / {charsTotal} chars</div>
        <code className="p6-path-text">
          {visible.slice(-36).map((c, i, arr) => (
            <span key={`${c.x},${c.y}`} style={{ color: ink(c.fill) }} className={i === arr.length - 1 && !done ? 'is-new' : ''}>{c.chunk}</span>
          ))}
          {!done && <span className="p6-caret">▌</span>}
        </code>
      </div>
    </div>
  );
}
