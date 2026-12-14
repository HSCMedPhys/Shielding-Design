import type { Project } from './types';
import { defaultDataTables } from './ncrp147';
import { defaultSources, newProject, uid } from './project';

const DB = 'shieldplan';
const STORE = 'kv';
const LEGACY_KEY = 'current-project'; // single-slot storage used before the project library
const INDEX_KEY = 'project-index';
const CURRENT_KEY = 'current-project-id';
const projectKey = (id: string) => `project:${id}`;

/** What the project list shows, kept separately so listing doesn't load every project's images. */
export interface ProjectMeta {
  id: string;
  name: string;
  roomType: Project['roomType'];
  images: number;
  barriers: number;
  updated: number; // ms since epoch
}

export function projectName(p: Project): string {
  const parts = [p.info.facility, p.info.room].map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts.join(' – ') : p.info.title.trim() || 'Untitled project';
}

export function projectMeta(p: Project, updated = Date.now()): ProjectMeta {
  return { id: p.id!, name: projectName(p), roomType: p.roomType, images: p.images.length, barriers: p.barriers.length, updated };
}

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest | void): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => res((r ? r.result : undefined) as T);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  } finally {
    db.close();
  }
}
const get = <T>(key: string) => tx<T | undefined>('readonly', (s) => s.get(key));

export async function listProjects(): Promise<ProjectMeta[]> {
  await migrateLegacy();
  const idx = (await get<ProjectMeta[]>(INDEX_KEY)) ?? [];
  return [...idx].sort((a, b) => b.updated - a.updated);
}

/** Read-modify-write the index inside one transaction, so concurrent saves/deletes can't lose entries. */
function withIndex(store: IDBObjectStore, fn: (idx: ProjectMeta[]) => ProjectMeta[]) {
  const r = store.get(INDEX_KEY);
  r.onsuccess = () => store.put(fn((r.result as ProjectMeta[] | undefined) ?? []), INDEX_KEY);
}

/** Save a project into the library (and make it the one reopened next time). */
export async function saveProject(p: Project): Promise<void> {
  const meta = projectMeta(p);
  await tx('readwrite', (s) => {
    s.put(p, projectKey(meta.id));
    s.put(meta.id, CURRENT_KEY);
    withIndex(s, (idx) => [...idx.filter((m) => m.id !== meta.id), meta]);
  });
}

export async function loadProject(id: string): Promise<Project | null> {
  const v = await get<Project>(projectKey(id));
  return v ? normalize(v) : null;
}

export async function deleteProject(id: string): Promise<void> {
  await tx('readwrite', (s) => {
    s.delete(projectKey(id));
    withIndex(s, (idx) => idx.filter((m) => m.id !== id));
  });
}

/** The project that was open last (or the most recently changed one). */
export async function loadLast(): Promise<Project | null> {
  try {
    const list = await listProjects();
    const cur = await get<string>(CURRENT_KEY);
    for (const id of [cur, ...list.map((m) => m.id)]) {
      if (!id) continue;
      const p = await loadProject(id);
      if (p) return p;
    }
    return null;
  } catch {
    return null;
  }
}

/** Move the old single "current project" slot into the library. */
async function migrateLegacy(): Promise<void> {
  const old = await get<Project>(LEGACY_KEY);
  if (!old) return;
  const p = normalize(old);
  await saveProject(p);
  await tx('readwrite', (s) => s.delete(LEGACY_KEY));
}

/** Ask the browser not to evict our storage under disk pressure; report usage. */
export async function storageInfo(): Promise<{ usedMB: number; quotaMB: number; persisted: boolean } | null> {
  if (!navigator.storage?.estimate) return null;
  const persisted = (await navigator.storage.persisted?.()) || (await navigator.storage.persist?.()) || false;
  const e = await navigator.storage.estimate();
  return { usedMB: (e.usage ?? 0) / 2 ** 20, quotaMB: (e.quota ?? 0) / 2 ** 20, persisted };
}

/** Copy of a project with a new id, named so it can be told apart in the list. */
export function duplicateProject(p: Project, suffix = ' (copy)'): Project {
  const c = structuredClone(p);
  c.id = uid();
  // mark the copy in whichever field the project's name comes from
  const field = c.info.room.trim() ? 'room' : c.info.facility.trim() ? 'facility' : 'title';
  c.info = { ...c.info, [field]: c.info[field] + suffix };
  return c;
}

/** Fill in any fields missing from older/foreign project files. */
export function normalize(raw: unknown): Project {
  const base = newProject();
  const p = raw as Partial<Project>;
  if (!p || typeof p !== 'object' || !Array.isArray(p.images)) throw new Error('Not a ShieldPlan project file');
  const dataDefaults = defaultDataTables();
  return {
    ...base,
    ...p,
    id: p.id ?? uid(),
    info: { ...base.info, ...(p.info ?? {}) },
    sources: Array.isArray(p.sources) ? p.sources : defaultSources(),
    barriers: (p.barriers ?? []).map((b) => ({
      ...b,
      geometry: b.geometry ?? null,
      contributions: b.contributions.map((c) => ({ ...c, sourceId: c.sourceId ?? null })),
    })),
    roomType: p.roomType ?? 'rad',
    // merge so projects saved before new workload distributions existed still get them
    data: {
      ...dataDefaults,
      ...(p.data ?? {}),
      distributions: { ...dataDefaults.distributions, ...(p.data?.distributions ?? {}) },
      ct: { ...dataDefaults.ct, ...(p.data?.ct ?? {}) },
      dbt: p.data?.dbt ?? dataDefaults.dbt,
      kvpPrimary: p.data?.kvpPrimary ?? dataDefaults.kvpPrimary,
      kvpSecondary: p.data?.kvpSecondary ?? dataDefaults.kvpSecondary,
      ctSecondary: p.data?.ctSecondary ?? dataDefaults.ctSecondary,
      dental: p.data?.dental ?? dataDefaults.dental,
      // nuclides merged one by one, so saved projects also get nuclides and fields (layers) added later
      pet: p.data?.pet ? { ...p.data.pet, nuclides: mergeNuclides(dataDefaults.pet.nuclides, p.data.pet.nuclides) } : dataDefaults.pet,
      nm: p.data?.nm ? { ...p.data.nm, nuclides: mergeNuclides(dataDefaults.nm.nuclides, p.data.nm.nuclides) } : dataDefaults.nm,
    },
    checklist: p.checklist ?? {},
    branding: { ...base.branding, ...(p.branding ?? {}) },
    constructionNotes: Array.isArray(p.constructionNotes) ? p.constructionNotes : base.constructionNotes,
  } as Project;
}

function mergeNuclides<T extends Record<string, object>>(defaults: T, saved: Partial<T> | undefined): T {
  const out = { ...defaults } as Record<string, object>;
  for (const [id, n] of Object.entries(saved ?? {})) if (n) out[id] = { ...(out[id] ?? {}), ...n };
  return out as T;
}

export function downloadProject(p: Project) {
  const blob = new Blob([JSON.stringify(p)], { type: 'application/json' });
  const a = document.createElement('a');
  const safe = (p.info.facility || p.info.title || 'project').replace(/[^\w\- ]+/g, '').trim() || 'project';
  a.href = URL.createObjectURL(blob);
  a.download = `${safe}${p.info.room ? ' - ' + p.info.room.replace(/[^\w\- ]+/g, '') : ''}.shieldplan.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function readProjectFile(f: File): Promise<Project> {
  return normalize(JSON.parse(await f.text()));
}
