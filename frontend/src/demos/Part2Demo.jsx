import './part2.css';
import { useEffect, useMemo, useState } from 'react';
import { makeLayout, snapToDestination } from './part2/core';
import { HybridPanel } from './part2/HybridPanel';
import { LearnPanel } from './part2/LearnPanel';
import { NavigatorOverview } from './part2/NavigatorOverview';
import { SearchPanel } from './part2/SearchPanel';

const TABS = [
  { id: 'overview', n: 1, name: 'Overview', sub: 'the visuals' },
  { id: 'search', n: 2, name: 'Search', sub: 'A* vs BFS' },
  { id: 'learn', n: 3, name: 'Learn', sub: 'Q-table live' },
  { id: 'hybrid', n: 4, name: 'Hybrid', sub: 'who decides?' },
];
const TAB_KEY = 'roboware.demo2.tab';
const readTab = () => { try { return localStorage.getItem(TAB_KEY) || 'overview'; } catch { return 'overview'; } };

function Stage({ layout, model }) {
  const [tab, setTab] = useState(readTab);
  const dest = useMemo(() => snapToDestination(layout, [21, 6]), [layout]);
  const destKey = `${dest[0]},${dest[1]}`;
  // The server's trained table for this goal: undefined while loading, null if there is none.
  const [real, setReal] = useState(() => (model?.id ? undefined : null));

  useEffect(() => {
    if (!model?.id) return undefined;
    let alive = true;
    fetch(`/api/models/${model.id}/qtable?dest=${destKey}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive) setReal(d?.values ?? null); })
      .catch(() => { if (alive) setReal(null); });
    return () => { alive = false; };
  }, [model?.id, destKey]);

  const choose = (id) => { setTab(id); try { localStorage.setItem(TAB_KEY, id); } catch { /* private window */ } };

  return (
    <div className="p2">
      <nav className="p2-tabs" aria-label="Demo steps">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`p2-tab${tab === t.id ? ' is-on' : ''}`} aria-pressed={tab === t.id} onClick={() => choose(t.id)}>
            <span className="p2-tab-n">{t.n}</span>
            <span className="p2-tab-copy"><b>{t.name}</b><small>{t.sub}</small></span>
          </button>
        ))}
      </nav>
      <div className="p2-body">
        {tab === 'overview' && <NavigatorOverview />}
        {tab === 'search' && <SearchPanel layout={layout} />}
        {tab === 'learn' && <LearnPanel layout={layout} dest={dest} />}
        {tab === 'hybrid' && <HybridPanel layout={layout} dest={dest} realTable={real} />}
      </div>
    </div>
  );
}

// Part 2: "Which move next?" Search (A*, BFS), learning (tabular Q) and the hybrid rule, on the real floor.
export default function Part2Demo() {
  const [state, setState] = useState({ layout: null, model: null, error: null });
  useEffect(() => {
    let alive = true;
    fetch('/api/layouts/default')
      .then((r) => { if (!r.ok) throw new Error(`layout ${r.status}`); return r.json(); })
      .then(async (data) => {
        const layout = makeLayout(data);
        let model = null;
        if (data.model_id) {
          try { const r = await fetch(`/api/models/${data.model_id}`); if (r.ok) model = await r.json(); } catch { /* demo works without it */ }
          model = model ?? { id: data.model_id };
        }
        if (alive) setState({ layout, model, error: null });
      })
      .catch((e) => { if (alive) setState({ layout: null, model: null, error: e.message }); });
    return () => { alive = false; };
  }, []);
  if (state.error) return <div className="demo-loading">Could not load the warehouse floor ({state.error}).</div>;
  if (!state.layout) return <div className="demo-loading">Loading the warehouse floor…</div>;
  return <Stage layout={state.layout} model={state.model} />;
}
