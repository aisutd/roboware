// The one control on every Navigator tab: a big green RUN that starts the demo over from the beginning.
export function RunButton({ onRun, running }) {
  return (
    <button type="button" className={`p2-run ${running ? 'is-running' : ''}`} onClick={onRun} data-sound="select">
      <span className="p2-run-led" aria-hidden="true" />RUN
    </button>
  );
}
