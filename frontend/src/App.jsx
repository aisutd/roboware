import { useEffect, useRef, useState } from 'react';
import { sound } from './lib/sound';
import { NavRail } from './components/NavRail';
import { OpeningScreen } from './components/OpeningScreen';
import { ToastProvider } from './components/Toast';
import { isPresentation } from './lib/presentations';
import { DemoView } from './views/DemoView';
import { HistoryView } from './views/HistoryView';
import { LayoutsView } from './views/LayoutsView';
import { ModelsView } from './views/ModelsView';
import { SessionView } from './views/SessionView';

function readStored(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage unavailable (private mode); the app still works without it
  }
}

// Every button in the app makes a soft click (or the sound named in its data-sound attribute).
// The first press anywhere also unlocks audio, which browsers keep muted until the user interacts.
function useButtonSounds() {
  useEffect(() => {
    const unlock = () => sound.unlock();
    const click = (event) => {
      const button = event.target.closest?.('button, [role="button"], a.clay-btn');
      if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;
      sound.play(button.dataset.sound || 'click');
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      document.removeEventListener('click', click, true);
    };
  }, []);
}

export default function App() {
  useButtonSounds();
  const [view, setView] = useState(() => { const v = readStored('roboware.view', 'session'); return ['session', 'models', 'layouts', 'history'].includes(v) || isPresentation(v) ? v : 'session'; });
  const [layoutHandoff, setLayoutHandoff] = useState(null);
  const [sessionId, setSessionId] = useState(() => readStored('roboware.session', null));

  const go = (next) => {
    setLayoutHandoff(null);
    setView(next);
    writeStored('roboware.view', next);
  };
  const configure = (id, next, modelId = null, simulationDraft = null) => {
    go(next);
    setLayoutHandoff({ id, view: next, modelId, simulationDraft });
  };
  const changeSession = (id) => {
    setLayoutHandoff(null);
    setSessionId(id);
    writeStored('roboware.session', id);
  };
  // The black title screen covers the app on every page load until START reveals it.
  const [opening, setOpening] = useState(true);
  // Stage mode: after RUN the whole app goes fullscreen showing just the warehouse (no left menu, panels
  // compressed on the left). Leaving fullscreen (Esc) brings the normal layout back.
  const [stage, setStage] = useState(false);
  useEffect(() => {
    const change = () => { if (!document.fullscreenElement) setStage(false); };
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  const enterStage = () => {
    const root = document.documentElement;
    if (!root.requestFullscreen) return;
    root.requestFullscreen().then(() => setStage(true)).catch(() => {});
  };

  // Keys 1–6 jump to presentation parts 1–6 and H goes home to the Session screen, from any screen (the
  // Session screen selects robots with Shift+1…8 instead). Not while typing, and not while a dialog or the
  // title screen is open.
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => {
    if (opening) return undefined;
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat) return;
      const home = event.key === 'h' || event.key === 'H';
      if (!home && !/^[1-6]$/.test(event.key)) return;
      const el = document.activeElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) || el?.isContentEditable) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return;
      event.preventDefault();
      const next = home ? 'session' : `demo-${event.key}`;
      if (viewRef.current === next) return;
      setLayoutHandoff(null);
      setView(next);
      writeStored('roboware.view', next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [opening]);

  return (
    <ToastProvider>
      <div className={`app-shell ${stage ? 'is-stage' : ''}`}>
        <a className="skip-link" href="#main-workspace">Skip to workspace</a>
        <NavRail view={view} onChange={go} />
        <main id="main-workspace" tabIndex={-1} className="app-main">
          {view === 'session' && <SessionView key={sessionId ?? 'empty'} stage={stage} sessionId={sessionId} onSessionChange={changeSession} onNavigate={go} initialLayoutId={layoutHandoff?.view === 'session' ? layoutHandoff.id : null} initialModelId={layoutHandoff?.view === 'session' ? layoutHandoff.modelId : null} initialDraft={layoutHandoff?.view === 'session' ? layoutHandoff.simulationDraft : null} onTrainRequested={(id, modelId, draft) => configure(id, 'models', modelId, draft)} />}
          {view === 'models' && <ModelsView initialLayoutId={layoutHandoff?.view === 'models' ? layoutHandoff.id : null} initialModelId={layoutHandoff?.view === 'models' ? layoutHandoff.modelId : null} onUseModel={(id, modelId) => configure(id, 'session', modelId, layoutHandoff?.simulationDraft)} onBackToSetup={layoutHandoff?.simulationDraft ? () => configure(layoutHandoff.id, 'session', layoutHandoff.modelId, layoutHandoff.simulationDraft) : null} onNavigate={go} />}
          {view === 'layouts' && <LayoutsView onUseLayout={configure} />}
          {isPresentation(view) && <DemoView view={view} />}
          {view === 'history' && (
            <HistoryView onOpenSession={(id) => { changeSession(id); go('session'); }} />
          )}
        </main>
      </div>
      {opening && (
        <OpeningScreen
          onRunPressed={enterStage}
          onRunStarted={(id) => { changeSession(id); go('session'); }}
          onDone={() => { setOpening(false); document.getElementById('main-workspace')?.focus(); }}
        />
      )}
    </ToastProvider>
  );
}
