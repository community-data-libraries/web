// The Data Cleaning Tool page (Data Resources → Data Cleaning Tool). This
// file stays light: the notebook itself (CodeMirror, Pyodide worker, SheetJS) is a
// separate chunk that is only downloaded when the visitor clicks "Launch the tool",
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
    // Named with aria-label: the "I have my dataset downloaded and ready!" heading goes away once the tool is launched.
    <section className="cdl-notebook panel-card" aria-label="Data cleaning tool">
      {open ? (
        <NotebookErrorBoundary>
          <Suspense fallback={<p className="nb-status">Loading the Data Cleaning Tool…</p>}>
            <NotebookPanel catalogHref={catalogHref} />
          </Suspense>
        </NotebookErrorBoundary>
      ) : (
        <div className="nb-intro">
          <h2 className="nb-ready-title">I have my dataset downloaded and ready!</h2>
          <button type="button" className="btn-download nb-launch" onClick={() => setOpen(true)}>
            Launch the tool
          </button>
          <p>The first launch might take a few extra seconds to load.</p>
        </div>
      )}
    </section>
  );
}
