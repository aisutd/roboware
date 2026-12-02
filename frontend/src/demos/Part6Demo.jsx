import './part6.css';
import { useState } from 'react';
import { PixelIcon } from '../components/PixelIcon';
import { PixelSection } from './part6/PixelSection';
import { PetsSection } from './part6/PetsSection';
import { SoundSection } from './part6/SoundSection';
import { CameraSection } from './part6/CameraSection';
import { LivingMapSlide } from './part6/LivingMapSlide';

// Part 6, Living Map and Experience: the live-map slide (a real session, with every layer and effect switchable),
// then four panels built only from the app's real art, pets, sound and camera code.
const TABS = [
  { key: 'live', label: 'Living map', icon: 'warehouse', Panel: LivingMapSlide },
  { key: 'pixels', label: 'Pixel art as data', icon: 'grid', Panel: PixelSection },
  { key: 'pets', label: 'Robot pets', icon: 'robot', Panel: PetsSection },
  { key: 'sound', label: 'Sound + gate', icon: 'sfx', Panel: SoundSection },
  { key: 'camera', label: 'Camera maths', icon: 'follow', Panel: CameraSection },
];

export default function Part6Demo() {
  const [tab, setTab] = useState('live');
  const { Panel } = TABS.find((t) => t.key === tab);
  return (
    <div className="p6">
      <nav className="p6-tabs" aria-label="Part 6 demo sections">
        {TABS.map((t, i) => (
          <button key={t.key} type="button" className="p6-tab" aria-pressed={t.key === tab} onClick={() => setTab(t.key)}>
            <span className="p6-tab-n">{i + 1}</span>
            <PixelIcon name={t.icon} />
            {t.label}
          </button>
        ))}
        <span className="p6-motto">render, never invent</span>
      </nav>
      <section className="p6-body" key={tab}>
        <Panel />
      </section>
    </div>
  );
}
