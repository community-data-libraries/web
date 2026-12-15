import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeCell, describeCells } from '../src/components/notebook/liteSteps.ts';
import type { CellState } from '../src/components/notebook/notebookStore.ts';

const cell = (code: string, extra: Partial<CellState> = {}): CellState => ({ id: 'c', code, status: 'ok', ...extra });

test('load cell is labelled with the file name', () => {
  assert.equal(describeCell(cell('# Load the dataset into a table called df\ndf = 1'), 0, 'data.csv').label, 'Load data.csv');
  assert.equal(describeCell(cell('df = 1'), 0).label, 'Load the data');
  assert.equal(describeCell(cell('df = 1'), 0).custom, false);
});

test('guided steps use their description comment', () => {
  const step = describeCell(cell("# Drop columns we don't need\ndf = df.drop(columns=[\"a\"])"), 1);
  assert.equal(step.label, "Drop columns we don't need");
  assert.equal(step.custom, false);
});

test('hand-written code is a custom step', () => {
  const step = describeCell(cell('df["x"] = 1'), 2);
  assert.equal(step.label, 'Custom code step');
  assert.equal(step.custom, true);
  assert.equal(describeCell(cell(''), 1).custom, true);
});

test('errors are summarised without the traceback', () => {
  const step = describeCell(
    cell('# Remove duplicate rows\nboom', {
      status: 'error',
      output: { stdout: '', error: { name: 'KeyError', message: "'a'", traceback: 'long...' } },
    }),
    1,
  );
  assert.equal(step.error, "KeyError: 'a'");
  assert.equal(describeCell(cell('# x', { status: 'ok' }), 1).error, undefined);
});

test('describeCells keeps order and ids', () => {
  const steps = describeCells([cell('a', { id: '1' }), cell('# b', { id: '2' })], 'f.csv');
  assert.deepEqual(
    steps.map((s) => [s.id, s.label]),
    [
      ['1', 'Load f.csv'],
      ['2', 'b'],
    ],
  );
});
