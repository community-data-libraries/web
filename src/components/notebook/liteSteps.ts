// Plain-language descriptions of notebook cells for the Lite (no-code) tab.
// Pure module: no DOM, no runtime imports.
import type { CellState } from './notebookStore';

export interface LiteStep {
  id: string;
  /** What the step does, in plain language. */
  label: string;
  /** True for a cell written by hand in the Code tab (no description comment). */
  custom: boolean;
  status: CellState['status'];
  /** One-line error message, without the traceback. */
  error?: string;
}

/**
 * Guided steps (and the load cell) start with a `# description` comment; that
 * comment is the step's label. Anything else is custom code from the Code tab.
 */
export function describeCell(cell: CellState, index: number, filename?: string): LiteStep {
  const firstLine = cell.code.trimStart().split('\n', 1)[0] ?? '';
  const comment = firstLine.startsWith('#') ? firstLine.replace(/^#+\s*/, '').trim() : '';
  let label: string;
  if (index === 0) label = filename ? `Load ${filename}` : 'Load the data';
  else label = comment || 'Custom code step';
  const err = cell.output?.error;
  return {
    id: cell.id,
    label,
    custom: index > 0 && !comment,
    status: cell.status,
    error: cell.status === 'error' && err ? `${err.name}: ${err.message}` : undefined,
  };
}

export function describeCells(cells: CellState[], filename?: string): LiteStep[] {
  return cells.map((c, i) => describeCell(c, i, filename));
}
