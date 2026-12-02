import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { SPEEDS } from './shared';

export function Transport({ playing, onToggle, onStep, onReset, speed, onSpeed, disabled = false, children }) {
  return (
    <div className="demo-controls p3-transport">
      <button type="button" className="px-btn px-small px-primary p3-play" onClick={onToggle} disabled={disabled && !playing}>
        {playing ? <Pause size={13} /> : <Play size={13} />}{playing ? 'Pause' : 'Play'}
      </button>
      <button type="button" className="px-btn px-small" onClick={onStep} disabled={playing || disabled}>
        <StepForward size={13} />Step
      </button>
      <span className="p3-speeds" role="group" aria-label="Speed">
        {SPEEDS.map((s) => (
          <button key={s.id} type="button" className="px-btn px-small px-toggle" aria-pressed={speed === s.id} onClick={() => onSpeed(s.id)}>
            {s.label}
          </button>
        ))}
      </span>
      <button type="button" className="px-btn px-small" onClick={onReset}><RotateCcw size={13} />Reset</button>
      {children}
    </div>
  );
}
