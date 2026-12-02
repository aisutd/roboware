import './part3.css';
import { useState } from 'react';
import ArbiterTab from './part3/ArbiterTab';
import LifecycleTab from './part3/LifecycleTab';
import SeedTab from './part3/SeedTab';

const TABS = [
  { id: 'arbiter', label: 'Collisions & deadlocks', Tab: ArbiterTab },
  { id: 'seed', label: 'Same seed → same run', Tab: SeedTab },
  { id: 'life', label: 'Lifecycle & battery', Tab: LifecycleTab },
];

// Part 3, The Simulation Engine: the move arbiter (resolve_moves + patience + detours) ported to JS and run
// on small hand-made grids, a determinism check, and the robot state machine with its battery thresholds.
export default function Part3Demo() {
  const [tab, setTab] = useState('arbiter');
  const { Tab } = TABS.find((t) => t.id === tab);
  return (
    <div className="p3">
      <div className="p3-tabs" role="tablist">
        {TABS.map((t, i) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} aria-pressed={t.id === tab}
            className="px-btn px-small px-toggle" onClick={() => setTab(t.id)}>
            <span className="px-led" /><b className="p3-tabnum">{i + 1}</b>{t.label}
          </button>
        ))}
      </div>
      <Tab key={tab} />
    </div>
  );
}
