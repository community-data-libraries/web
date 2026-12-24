// The Data Cleaning Tool page (Data Resources → Data Cleaning Tool). This
// file stays light: the notebook itself (CodeMirror, Pyodide worker, SheetJS) is a
// separate chunk that is only downloaded when the visitor clicks "Open the tool",
// or straight away when there is saved work to pick up again.
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { loadFile as loadSavedFile } from './notebookPersist';
import './notebook.css';

const NotebookPanel = lazy(() => import('./NotebookPanel'));

/** Catches a failed chunk download or a render error in the notebook. */
class NotebookErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <p className="nb-error-text" role="alert">
          Couldn&apos;t load the Data Cleaning Tool. Reload the page.
        </p>
      );
    }
    return this.props.children;
  }
}

export default function Notebook({ catalogHref }: { catalogHref: string }) {
  const [open, setOpen] = useState(false);

  // A file saved from an earlier visit: reopen the notebook so the work comes back.
  useEffect(() => {
    let live = true;
    void loadSavedFile().then((f) => {
      if (live && f) setOpen(true);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <section className="cdl-notebook panel-card" aria-labelledby="cdl-notebook-title">
      <h2 className="section-title" id="cdl-notebook-title">
        Clean a dataset
      </h2>
      {open ? (
        <NotebookErrorBoundary>
          <Suspense fallback={<p className="nb-status">Loading the Data Cleaning Tool…</p>}>
            <NotebookPanel catalogHref={catalogHref} />
          </Suspense>
        </NotebookErrorBoundary>
      ) : (
        <div className="nb-intro">
          <p>Write and run Python (pandas) right here. The first time takes a few seconds to load.</p>
          <button type="button" className="btn-download" onClick={() => setOpen(true)}>
            Open the tool
          </button>
        </div>
      )}
    </section>
  );
}
