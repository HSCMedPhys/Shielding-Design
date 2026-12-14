/**
 * "Cloud folder" sync: mirror every project as a .shieldplan.json file in a folder the user picks, such as
 * iCloud Drive, OneDrive, Dropbox or Google Drive on their computer. The cloud app does the actual syncing.
 * Uses the File System Access API (Chrome / Edge on Mac and Windows; not Safari or Firefox).
 */
import type { Project } from './types';
import { projectName, readProjectFile } from './storage';

const DB = 'shieldplan';
const STORE = 'kv';
const FOLDER_KEY = 'sync-folder';
const FILES_KEY = 'sync-files'; // project id -> file name written in the folder

export const EXT = '.shieldplan.json';

type Perm = 'granted' | 'prompt' | 'denied';
interface DirHandle extends FileSystemDirectoryHandle {
  queryPermission?: (d: { mode: 'readwrite' }) => Promise<Perm>;
  requestPermission?: (d: { mode: 'readwrite' }) => Promise<Perm>;
}

export const syncSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const t = db.transaction(STORE, mode);
      const q = fn(t.objectStore(STORE));
      t.oncomplete = () => {
        db.close();
        res((q ? q.result : undefined) as T);
      };
      t.onerror = () => {
        db.close();
        rej(t.error);
      };
    };
  });
}

export async function getFolder(): Promise<DirHandle | null> {
  try {
    return ((await idb<DirHandle | undefined>('readonly', (s) => s.get(FOLDER_KEY))) ?? null) as DirHandle | null;
  } catch {
    return null;
  }
}

export async function folderPermission(h: DirHandle): Promise<Perm> {
  if (!h.queryPermission) return 'granted';
  return h.queryPermission({ mode: 'readwrite' });
}

/** Must be called from a click (the browser asks the user). */
export async function reconnectFolder(h: DirHandle): Promise<boolean> {
  if (!h.requestPermission) return true;
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
}

/** Let the user pick the folder (must be called from a click). */
export async function chooseFolder(): Promise<DirHandle | null> {
  const picker = (window as unknown as { showDirectoryPicker: (o?: object) => Promise<DirHandle> }).showDirectoryPicker;
  try {
    const h = await picker({ id: 'shieldplan', mode: 'readwrite' });
    await idb('readwrite', (s) => {
      s.put(h, FOLDER_KEY);
      s.put({}, FILES_KEY);
    });
    return h;
  } catch (e) {
    if ((e as Error).name === 'AbortError') return null;
    throw e;
  }
}

export async function unlinkFolder() {
  await idb('readwrite', (s) => {
    s.delete(FOLDER_KEY);
    s.delete(FILES_KEY);
  });
}

async function fileMap(): Promise<Record<string, string>> {
  return (await idb<Record<string, string> | undefined>('readonly', (s) => s.get(FILES_KEY))) ?? {};
}

/** File name for a project: its name, made safe; a short id is added if another project already uses that name. */
export function fileNameFor(p: Project, taken: Record<string, string>): string {
  const base = projectName(p).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled project';
  const clash = Object.entries(taken).some(([id, f]) => id !== p.id && f.toLowerCase() === (base + EXT).toLowerCase());
  return clash ? `${base} (${p.id!.slice(0, 4)})${EXT}` : base + EXT;
}

/** Write (or rename) a project's file in the folder. Returns the file name. */
export async function writeToFolder(h: DirHandle, p: Project): Promise<string> {
  const map = await fileMap();
  const name = fileNameFor(p, map);
  const fh = await h.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(new Blob([JSON.stringify(p)], { type: 'application/json' }));
  await w.close();
  const old = map[p.id!];
  if (old && old !== name) await h.removeEntry(old).catch(() => {});
  map[p.id!] = name;
  await idb('readwrite', (s) => s.put(map, FILES_KEY));
  return name;
}

/** Remove a deleted project's file from the folder (moved to the cloud service's trash by most sync apps). */
export async function removeFromFolder(h: DirHandle, id: string) {
  const map = await fileMap();
  if (map[id]) await h.removeEntry(map[id]).catch(() => {});
  delete map[id];
  await idb('readwrite', (s) => s.put(map, FILES_KEY));
}

export interface FolderFile {
  name: string;
  lastModified: number;
  size: number;
  /** project id, when this computer wrote the file */
  id: string | null;
  handle: FileSystemFileHandle;
}

export async function listFolder(h: DirHandle): Promise<FolderFile[]> {
  const map = await fileMap();
  const byName = Object.fromEntries(Object.entries(map).map(([id, f]) => [f, id]));
  const out: FolderFile[] = [];
  for await (const entry of h.values()) {
    if (entry.kind !== 'file' || !entry.name.toLowerCase().endsWith(EXT)) continue;
    const f = await (entry as FileSystemFileHandle).getFile();
    out.push({ name: entry.name, lastModified: f.lastModified, size: f.size, id: byName[entry.name] ?? null, handle: entry as FileSystemFileHandle });
  }
  return out.sort((a, b) => b.lastModified - a.lastModified);
}

export async function readFolderFile(f: FolderFile): Promise<Project> {
  return readProjectFile(await f.handle.getFile());
}
