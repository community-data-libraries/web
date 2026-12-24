// The notebook itself, loaded lazily by Notebook.tsx when "Launch the tool" is clicked.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ExcelLayout } from '@lib/api/backend';
import { clearSaved, loadSavedCode, markStaleFrom, newCell, restoreCells, saveCode } from './notebookStore';
import {
  detectEncoding,
  errorMessage,
  loadCodeFor,
  textFormat,
  uploadKind,
  type NotebookFile,
} from './notebookFiles';
import { readLayout, uploadLayout } from './notebookExcel';
import { loadFile as loadSavedFile, saveFile } from './notebookPersist';
import { safeFileName } from './pyodideProtocol';
import { usePyodide, type DfInfo } from './usePyodide';
import { useNotebookRunner } from './useNotebookRunner';
import ActionMenu from './ActionMenu';
import Cell from './Cell';
import DataView from './DataView';
import LiteView from './LiteView';
import ExportMenu from './ExportMenu';
import NotebookTabs, { type NotebookTab } from './NotebookTabs';
import UploadZone, { UNSUPPORTED_FILE } from './UploadZone';

export type { NotebookFile } from './notebookFiles';

/** What the Task 10 "+ Cleaning step ▾" menu needs from the notebook. */
export interface CleaningSlotProps {
  dfInfo: DfInfo | null | undefined;
  /** Inserts a cell after the focused cell (or at the end) and runs it. Ignored during Run all. */
  insertCellAndRun: (code: string) => void;
  disabled: boolean;
}

function CleaningStepSlot({ dfInfo, insertCellAndRun, disabled }: CleaningSlotProps) {
  return (
    <ActionMenu
      columns={dfInfo?.columns ?? []}
      rows={dfInfo?.rows ?? 0}
      disabled={disabled || !dfInfo}
      disabledReason={dfInfo ? 'Wait for Run all to finish' : 'Load the data first'}
      onInsert={insertCellAndRun}
    />
  );
}

/** Saved cell code lives under this key: the page has one notebook workspace. */
const WORKSPACE = 'workspace';

/** One numbered step: a light-yellow block with a big number, then the step's heading and content. */
function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="nb-stage">
      <div className="nb-stage-num">
        <span className="nb-visually-hidden">Step </span>
        {n}
        {/* Decorative label; screen readers already hear "Step n" above */}
        <span className="nb-stage-label" aria-hidden="true">
          Step
        </span>
      </div>
      <div className="nb-stage-body">
        <h2 className="nb-stage-title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/**
 * The notebook never fetches datasets itself: visitors download a file from the
 * Data Catalog (the original provider, under its terms of use) and upload it here.
 */
function GetTheData({ catalogHref }: { catalogHref: string }) {
  return (
    <div className="nb-get-data">
      <p>
        Please go to the <a href={catalogHref}>Data Catalog</a> to download a dataset.
      </p>
    </div>
  );
}

const RESTARTED = 'Python restarted. Run the cells again to rebuild df.';

export default function NotebookPanel({ catalogHref }: { catalogHref: string }) {
  const sourceId = WORKSPACE;
  const py = usePyodide();
  const { start, writeFile, run, restart, exportDf } = py;

  const [notice, setNotice] = useState('');
  const clearNotice = useCallback(() => setNotice(''), []);
  const runner = useNotebookRunner(run, clearNotice);
  const { cells, cellsRef, setCells, dfInfo, setDfInfo, runningAll, generation, cancel, runCellById, runCell, runAll } =
    runner;

  const [file, setFileState] = useState<NotebookFile | null>(null);
  const fileRef = useRef<NotebookFile | null>(null);
  const setFile = useCallback((f: NotebookFile) => {
    fileRef.current = f;
    setFileState(f);
    void saveFile(f); // so a refresh can bring it back
  }, []);

  const [loadError, setLoadError] = useState('');
  const [runAllHint, setRunAllHint] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [tab, setTab] = useState<NotebookTab>('lite');

  /**
   * Puts a file into Python and makes the load cell read it, then runs the load
   * cell. `resume`: the file came back after a refresh, so run the saved steps too.
   */
  const loadFile = useCallback(
    async (f: NotebookFile, resume = false) => {
      cancel(); // stops a Run all in progress; its later cells must not run against the new df
      setFile(f);
      const code = loadCodeFor(f);
      if (cellsRef.current.length === 0) {
        const restored = restoreCells(code, loadSavedCode(sourceId));
        setCells(() => restored);
        setRunAllHint(!resume && restored.length > 1);
      } else {
        // Replace the load cell; keep later cells but mark them out of date.
        setCells((cs) => markStaleFrom([{ ...cs[0], code, status: 'idle', output: undefined }, ...cs.slice(1)], 0));
      }
      const gen = generation.current;
      try {
        await writeFile(f.filename, f.bytes, f.format);
      } catch (e) {
        if (gen === generation.current) {
          setLoadError(`Couldn't load the dataset: ${errorMessage(e)}`);
          setUploadOpen(true);
        }
        return;
      }
      if (gen !== generation.current) return;
      if (resume) {
        await runAll();
        return;
      }
      const first = cellsRef.current[0];
      if (first) await runCellById(first.id);
    },
    [cancel, cellsRef, generation, runAll, runCellById, setCells, setFile, sourceId, writeFile],
  );


  // On open: start Python, and bring back the file (and its steps) from an earlier
  // visit. Otherwise the visitor uploads the file they downloaded.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    start();
    void loadSavedFile().then((saved) => {
      if (saved && !fileRef.current) void loadFile(saved, true);
    });
  }, [loadFile, start]);

  /** After Python failed to load: start a fresh worker and load the file into it again. */
  async function retryPython() {
    setLoadError('');
    try {
      await restart();
    } catch (e) {
      setLoadError(`Python couldn't restart: ${errorMessage(e)}`);
      return;
    }
    const f = fileRef.current;
    if (f) await loadFile(f);
  }

  // Save cell code (not outputs) 500 ms after the last change, and when leaving the page.
  const codeKey = JSON.stringify(cells.map((c) => c.code));
  const dirty = useRef(false);
  useEffect(() => {
    if (cellsRef.current.length === 0) return;
    dirty.current = true;
    const t = window.setTimeout(() => {
      saveCode(sourceId, cellsRef.current);
      dirty.current = false;
    }, 500);
    return () => window.clearTimeout(t);
  }, [cellsRef, codeKey, sourceId]);
  useEffect(() => {
    const flush = () => {
      if (dirty.current && cellsRef.current.length) saveCode(sourceId, cellsRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [cellsRef, sourceId]);

  function changeCode(id: string, code: string) {
    const index = cellsRef.current.findIndex((c) => c.id === id);
    if (index < 0 || cellsRef.current[index].code === code) return; // echo of an outside change
    setCells((cs) => markStaleFrom(cs.map((c, i) => (i === index ? { ...c, code } : c)), index));
  }

  function moveCell(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (index < 1 || target < 1 || target >= cellsRef.current.length) return;
    setCells((cs) => {
      const next = [...cs];
      [next[index], next[target]] = [next[target], next[index]];
      return markStaleFrom(next, Math.min(index, target) - 1);
    });
  }

  function deleteCell(index: number) {
    if (index < 1) return;
    setCells((cs) => markStaleFrom(cs.filter((_, i) => i !== index), index - 1));
  }

  function addCodeCell() {
    const cell = newCell('');
    setCells((cs) => [...cs, cell]);
    setFocusId(cell.id);
    // A new blank cell is for typing, so show it.
    setTab('code');
  }

  const insertAfter = runner.insertCellAndRun;
  const insertCellAndRun = useCallback((code: string) => insertAfter(code, activeId), [activeId, insertAfter]);
  // The Lite tab has no focused cell: new steps go at the end.
  const appendStepAndRun = useCallback((code: string) => insertAfter(code, null), [insertAfter]);

  function runAllSteps() {
    setRunAllHint(false);
    void runAll();
  }

  async function stop() {
    cancel();
    try {
      await restart();
    } catch (e) {
      setLoadError(`Python couldn't restart: ${errorMessage(e)}`);
      return;
    }
    setCells((cs) => cs.map((c) => ({ ...c, status: 'stale' })));
    setDfInfo(undefined);
    setNotice(RESTARTED);
    const f = fileRef.current;
    if (f) {
      writeFile(f.filename, f.bytes, f.format).catch((e) => setLoadError(`Couldn't load the dataset: ${errorMessage(e)}`));
    }
  }

  function reset() {
    if (!window.confirm('Delete all your cells and start again from the load cell?')) return;
    cancel();
    setRunAllHint(false);
    setNotice('');
    clearSaved(sourceId);
    const f = fileRef.current;
    if (!f) {
      setCells(() => []);
      return;
    }
    const load = newCell(loadCodeFor(f));
    setCells(() => [load]);
    void runCellById(load.id);
  }

  async function onUpload(upload: File) {
    setUploadError('');
    const filename = safeFileName(upload.name);
    if (!filename) {
      setUploadError("That file name can't be used. Rename the file and try again.");
      return;
    }
    const kind = uploadKind(filename);
    if (!kind) {
      setUploadError(UNSUPPORTED_FILE);
      return;
    }
    let f: NotebookFile;
    try {
      const bytes = new Uint8Array(await upload.arrayBuffer());
      if (kind === 'excel') {
        const layout = await uploadLayout(bytes);
        f = { filename, bytes, format: layout.format, layout };
      } else {
        const format = textFormat(filename, bytes);
        f = { filename, bytes, format, encoding: detectEncoding(bytes) };
      }
    } catch (e) {
      setUploadError(`Couldn't read that file: ${errorMessage(e)}`);
      return;
    }
    setLoadError('');
    setUploadOpen(false);
    await loadFile(f);
  }

  // Sheet / header row selects for an uploaded Excel file.
  async function changeUploadLayout(sheet: string, headerRow?: number) {
    const f = fileRef.current;
    if (!f || !f.layout) return;
    let layout: ExcelLayout;
    try {
      layout = await readLayout(f.bytes, { visitor: { sheet, headerRow } });
    } catch (e) {
      setUploadError(`Couldn't read that sheet: ${errorMessage(e)}`);
      return;
    }
    cancel(); // stops a Run all in progress before the load cell changes
    setUploadError('');
    const next = { ...f, layout };
    setFile(next);
    const code = loadCodeFor(next);
    setCells((cs) => markStaleFrom([{ ...cs[0], code }, ...cs.slice(1)], 0));
    const first = cellsRef.current[0];
    if (first) await runCellById(first.id);
  }

  const pyStatus =
    py.state === 'loading' ? py.status : py.state === 'error' ? `Python couldn't start: ${py.status}` : '';
  const statusText = pyStatus;
  const hasCells = cells.length > 0;
  const anyRunning = cells.some((c) => c.status === 'running');
  const errorCount = cells.filter((c) => c.status === 'error').length;
  // Steps after the load cell; the error count is shown so a failed step isn't missed from the data tab.
  const stepsBadge = errorCount > 0 ? `${errorCount} ${errorCount === 1 ? 'error' : 'errors'}` : String(Math.max(cells.length - 1, 0));
  const dataBadge = dfInfo ? `${dfInfo.rows.toLocaleString()} × ${dfInfo.cols.toLocaleString()}` : undefined;
  const excelLayout = file?.layout;
  const exportMenu = (
    <ExportMenu
      sourceId={file ? file.filename.replace(/\.[^.]+$/, '') : 'dataset'}
      file={file}
      cells={cells}
      exportDf={exportDf}
      disabled={!hasCells || runningAll || anyRunning}
      disabledReason={hasCells ? 'Wait for the running cell to finish' : 'Load the data first'}
    />
  );

  return (
    <div className="nb-panel">
      <p className="nb-status" role="status">
        {statusText || notice}
      </p>
      {py.state === 'error' && (
        <button type="button" className="nb-btn" onClick={() => void retryPython()}>
          Try again
        </button>
      )}
      {loadError && (
        <p className="nb-error-text" role="alert">
          {loadError}
        </p>
      )}
      {/* Always shown, even after a file is loaded, so the steps read 1, 2, 3 */}
      <Step n={1} title="Find the data you want to use.">
        <GetTheData catalogHref={catalogHref} />
      </Step>
      <Step n={2} title="Upload your data file here.">
        <div className="nb-file-row">
          {file && (
            <p className="nb-file">
              File: <code>{file.filename}</code>
            </p>
          )}
          <UploadZone
            // Until a file is loaded, uploading is the only way in, so keep the drop area open.
            expanded={!file || uploadOpen}
            hasFile={Boolean(file)}
            onToggle={() => setUploadOpen((o) => !o)}
            onFile={(f) => void onUpload(f)}
            error={uploadError}
          />
        </div>
        {excelLayout && (
          <div className="nb-excel-controls">
            <label className="nb-field">
              <span>Sheet</span>
              <select value={excelLayout.sheet} onChange={(e) => void changeUploadLayout(e.target.value)}>
                {excelLayout.sheets.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="nb-field">
              <span>Header row</span>
              <select
                value={String(excelLayout.headerRow)}
                onChange={(e) => void changeUploadLayout(excelLayout.sheet, Number(e.target.value))}
              >
                {Array.from({ length: Math.max(20, excelLayout.headerRow) }, (_, i) => (
                  <option key={i} value={String(i + 1)}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </Step>

      <Step n={3} title="Optimize your dataset!">
        {/* Until a file is loaded (no cells yet), say how to get started */}
        {!hasCells && (
          <p className="nb-stage-intro">Upload the file above to start. Then add cleaning steps from the menu.</p>
        )}
        {runAllHint && (
          <p className="nb-hint">Your saved steps are back. Click Run all to run them on the data.</p>
        )}

        <NotebookTabs
          active={tab}
          onChange={setTab}
          tabs={[
            {
              id: 'lite',
              label: 'Lite (no code)',
              badge: hasCells ? stepsBadge : undefined,
              panel: (
                <LiteView
                  cells={cells}
                  filename={file?.filename}
                  dfInfo={dfInfo}
                  runningAll={runningAll}
                  addStep={
                    <CleaningStepSlot
                      dfInfo={dfInfo}
                      insertCellAndRun={appendStepAndRun}
                      disabled={!hasCells || runningAll}
                    />
                  }
                  exportMenu={exportMenu}
                  onRunAll={runAllSteps}
                  onMove={(i, delta) => {
                    moveCell(i, delta);
                    runAllSteps();
                  }}
                  onDelete={(i) => {
                    deleteCell(i);
                    runAllSteps();
                  }}
                  onReset={reset}
                  onShowCode={() => setTab('code')}
                />
              ),
            },
            {
              id: 'code',
              label: 'Code',
              panel: (
                <div className="nb-code">
                  <div className="nb-toolbar" role="toolbar" aria-label="Notebook">
                    <button
                      type="button"
                      className="nb-btn nb-btn--primary"
                      onClick={runAllSteps}
                      disabled={!hasCells || runningAll}
                    >
                      Run all
                    </button>
                    <button type="button" className="nb-btn" onClick={addCodeCell} disabled={!hasCells}>
                      + Code cell
                    </button>
                    <CleaningStepSlot
                      dfInfo={dfInfo}
                      insertCellAndRun={insertCellAndRun}
                      disabled={!hasCells || runningAll}
                    />
                    {exportMenu}
                    <button type="button" className="nb-btn" onClick={() => void stop()}>
                      Stop
                    </button>
                    <button type="button" className="nb-btn" onClick={reset}>
                      Reset
                    </button>
                  </div>
                  <div className="nb-cells">
                    {cells.map((cell, i) => (
                      <Cell
                        key={cell.id}
                        cell={cell}
                        index={i}
                        count={cells.length}
                        isLoad={i === 0}
                        autoFocus={cell.id === focusId}
                        runDisabled={runningAll}
                        onChange={(code) => changeCode(cell.id, code)}
                        onRun={() => runCell(cell.id)}
                        onMoveUp={() => moveCell(i, -1)}
                        onMoveDown={() => moveCell(i, 1)}
                        onDelete={() => deleteCell(i)}
                        onFocus={() => setActiveId(cell.id)}
                      />
                    ))}
                  </div>
                </div>
              ),
            },
            { id: 'data', label: 'Data preview', badge: dataBadge, panel: <DataView info={dfInfo} /> },
          ]}
        />
      </Step>
    </div>
  );
}
