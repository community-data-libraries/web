// The Lite tab: the same notebook, without code. Steps are listed in plain
// language, added through the guided "+ Cleaning step" menu, and the cleaned
// table is shown underneath. The Code tab shows the pandas code behind each step.
import type { ReactNode } from 'react';
import type { CellState } from './notebookStore';
import { describeCells } from './liteSteps';
import DataView from './DataView';
import type { DfInfo } from './usePyodide';

interface Props {
  cells: CellState[];
  filename?: string;
  dfInfo: DfInfo | null | undefined;
  runningAll: boolean;
  /** The "+ Cleaning step" menu (shared with the Code tab). */
  addStep: ReactNode;
  /** The Export menu (shared with the Code tab). */
  exportMenu: ReactNode;
  onRunAll: () => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onDelete: (index: number) => void;
  onReset: () => void;
  onShowCode: () => void;
}

const STATUS: Record<CellState['status'], { icon: string; text: string }> = {
  idle: { icon: '○', text: 'Not run yet' },
  running: { icon: '…', text: 'Running' },
  ok: { icon: '✓', text: 'Done' },
  error: { icon: '!', text: 'Error' },
  stale: { icon: '↻', text: 'Needs to run again' },
};

export default function LiteView(props: Props) {
  const { cells, dfInfo, runningAll } = props;
  const steps = describeCells(cells, props.filename);
  const hasCells = cells.length > 0;
  const busy = runningAll || cells.some((c) => c.status === 'running');
  const needsRun = cells.some((c) => c.status === 'idle' || c.status === 'stale');

  return (
    <div className="nb-lite">
      <div className="nb-toolbar" role="toolbar" aria-label="Cleaning steps">
        {props.addStep}
        {needsRun && (
          <button type="button" className="nb-btn nb-btn--primary" onClick={props.onRunAll} disabled={busy}>
            Run all steps
          </button>
        )}
        {props.exportMenu}
        <button type="button" className="nb-btn" onClick={props.onReset} disabled={!hasCells}>
          Start over
        </button>
      </div>

      {hasCells ? (
        <ol className="nb-steps" aria-label="Cleaning steps">
          {steps.map((step, i) => {
            const status = STATUS[step.status];
            const n = i + 1;
            return (
              <li key={step.id} className={`nb-step nb-step--${step.status}`}>
                <span className="nb-step-status" title={status.text} aria-hidden="true">
                  {status.icon}
                </span>
                <div className="nb-step-body">
                  <p className="nb-step-label">
                    <span className="nb-visually-hidden">
                      Step {n}, {status.text}:{' '}
                    </span>
                    {step.label}
                  </p>
                  {step.custom && (
                    <p className="nb-muted">
                      Written by hand.{' '}
                      <button type="button" className="nb-link-btn" onClick={props.onShowCode}>
                        See the code
                      </button>
                    </p>
                  )}
                  {step.error && (
                    <p className="nb-error-text" role="alert">
                      {step.error}
                    </p>
                  )}
                </div>
                {i > 0 && (
                  <div className="nb-step-actions">
                    <button
                      type="button"
                      className="nb-btn"
                      onClick={() => props.onMove(i, -1)}
                      disabled={busy || i <= 1}
                      aria-label={`Move step ${n} up`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="nb-btn"
                      onClick={() => props.onMove(i, 1)}
                      disabled={busy || i >= cells.length - 1}
                      aria-label={`Move step ${n} down`}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="nb-btn"
                      onClick={() => props.onDelete(i)}
                      disabled={busy}
                      aria-label={`Remove step ${n}`}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="nb-muted">Upload the file above to start. Then add cleaning steps from the menu.</p>
      )}

      {hasCells && cells.length === 1 && dfInfo && (
        <p className="nb-hint">Use “+ Cleaning step” to drop columns, fill missing values, filter rows and more.</p>
      )}

      <DataView info={dfInfo} />
    </div>
  );
}
