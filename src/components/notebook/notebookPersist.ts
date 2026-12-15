// Keeps the visitor's uploaded file in IndexedDB so a page refresh can pick up
// where they left off. (The cells' code is saved separately, in localStorage, by
// notebookStore.) Everything here is best-effort: private windows, blocked
// storage or a full quota just mean nothing is restored.
import type { NotebookFile } from './notebookFiles';

const DB_NAME = 'cdl-notebook';
const STORE = 'files';
const KEY = 'current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function isNotebookFile(v: unknown): v is NotebookFile {
  const f = v as NotebookFile | null;
  return !!f && typeof f.filename === 'string' && f.bytes instanceof Uint8Array && typeof f.format === 'string';
}

export async function saveFile(file: NotebookFile): Promise<void> {
  try {
    await withStore('readwrite', (s) => s.put(file, KEY));
  } catch {
    // Best-effort, see above.
  }
}

export async function loadFile(): Promise<NotebookFile | null> {
  try {
    const value = await withStore('readonly', (s) => s.get(KEY));
    return isNotebookFile(value) ? value : null;
  } catch {
    return null;
  }
}

export async function clearFile(): Promise<void> {
  try {
    await withStore('readwrite', (s) => s.delete(KEY));
  } catch {
    // Best-effort, see above.
  }
}
