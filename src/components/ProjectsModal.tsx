import { useEffect, useState } from 'react';
import { roomTypeInfo } from '../project';
import { listProjects, storageInfo, type ProjectMeta } from '../storage';
import { listFolder, readFolderFile, syncSupported, type FolderFile } from '../cloudSync';
import type { Project } from '../types';

export interface SyncProps {
  folder: FileSystemDirectoryHandle | null;
  status: 'off' | 'ok' | 'reconnect' | 'saving' | 'error';
  at?: number;
  onLink: () => void;
  onUnlink: () => void;
  onReconnect: () => void;
  /** replace = load over the library copy without asking (a newer copy from the folder) */
  onOpenFile: (p: Project, replace: boolean) => void;
}

function ago(ms: number): string {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** The browser's project library: open, duplicate, delete, start or import projects. */
export function ProjectsModal({
  currentId,
  refresh,
  onOpen,
  onNew,
  onDuplicate,
  onDelete,
  onImport,
  onExport,
  onClose,
  sync,
}: {
  sync: SyncProps;
  currentId: string | undefined;
  /** bump to reload the list */
  refresh: number;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onImport: () => void;
  onExport: () => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<ProjectMeta[] | null>(null);
  const [filter, setFilter] = useState('');
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof storageInfo>>>(null);
  useEffect(() => {
    listProjects().then(setList).catch(() => setList([]));
    storageInfo().then(setUsage).catch(() => setUsage(null));
  }, [refresh]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const shown = (list ?? []).filter((m) => m.name.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div className="modal projects-modal" onPointerDown={(e) => e.stopPropagation()}>
        <div className="pm-head">
          <h3>Projects</h3>
          <div className="spacer" />
          <button className="primary" onClick={onNew}>
            ＋ New project
          </button>
          <button onClick={onImport}>Import file…</button>
          <button onClick={onExport} title="Download the open project as a .shieldplan.json file (backup or to send to someone)">
            Export open project
          </button>
        </div>
        <p className="small muted">
          Projects are saved automatically in this browser on this computer. Export a file to back one up, move it to another
          computer, or send it to a colleague.
        </p>
        {(list?.length ?? 0) > 6 && <input className="pm-filter" placeholder="Filter by facility or room…" value={filter} onChange={(e) => setFilter(e.target.value)} />}
        <div className="pm-list">
          {list === null && <div className="muted small">Loading…</div>}
          {list !== null && !shown.length && <div className="muted small">No projects{filter ? ' match' : ' yet'}.</div>}
          {shown.map((m) => (
            <div key={m.id} className={`pm-row ${m.id === currentId ? 'current' : ''}`}>
              <button className="pm-open" onClick={() => onOpen(m.id)} disabled={m.id === currentId}>
                <span className="pm-name">{m.name}</span>
                <span className="small muted">
                  {roomTypeInfo(m.roomType).short} · {m.images} drawing{m.images === 1 ? '' : 's'} · {m.barriers} barrier{m.barriers === 1 ? '' : 's'} ·
                  edited {ago(m.updated)}
                  {m.id === currentId ? ' · open now' : ''}
                </span>
              </button>
              <button onClick={() => onDuplicate(m.id)} title="Make a copy (e.g. a similar room or a revision)">
                Duplicate
              </button>
              <button
                className="danger"
                onClick={() => confirm(`Delete “${m.name}” from this browser? This cannot be undone. Export it first if you may need it.`) && onDelete(m.id)}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
        <CloudSection sync={sync} list={list ?? []} refresh={refresh} />
        {usage && (
          <p className="small muted">
            Browser storage used: {usage.usedMB < 10 ? usage.usedMB.toFixed(1) : Math.round(usage.usedMB)} MB of about{' '}
            {usage.quotaMB > 2048 ? `${Math.round(usage.quotaMB / 1024)} GB` : `${Math.round(usage.quotaMB)} MB`}
            {usage.persisted ? ' · protected from automatic clean-up' : ' · the browser may clear it if the disk gets full, so export important projects'}.
          </p>
        )}
        <div className="modal-actions">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** Link a cloud-synced folder (iCloud Drive, OneDrive, Dropbox, Google Drive) and open projects from it. */
function CloudSection({ sync, list, refresh }: { sync: SyncProps; list: ProjectMeta[]; refresh: number }) {
  const [files, setFiles] = useState<FolderFile[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    setFiles(null);
    setErr(null);
    if (sync.folder && sync.status !== 'reconnect')
      listFolder(sync.folder as never)
        .then(setFiles)
        .catch((e) => setErr((e as Error).message));
  }, [sync.folder, sync.status, refresh]);

  if (!syncSupported())
    return (
      <div className="cloud-box">
        <b>☁ Save to iCloud Drive, OneDrive, Dropbox or Google Drive</b>
        <p className="small muted">
          Automatic saving to a cloud folder needs Chrome or Edge. In Safari or Firefox, use <b>Export</b> and save the file into your
          iCloud Drive (or other cloud) folder. In Safari you can make that automatic for downloads: Settings › General › File download
          location › choose a folder in iCloud Drive.
        </p>
      </div>
    );

  if (!sync.folder)
    return (
      <div className="cloud-box">
        <div className="cloud-head">
          <b>☁ Also save projects to a cloud folder</b>
          <div className="spacer" />
          <button onClick={sync.onLink}>Choose folder…</button>
        </div>
        <p className="small muted">
          Pick a folder that your cloud service syncs, for example a “ShieldPlan” folder in iCloud Drive, OneDrive, Dropbox or Google Drive.
          Every project is then also saved there as a file, so it is backed up and you can open it on another computer.
        </p>
      </div>
    );

  const meta = new Map(list.map((m) => [m.id, m]));
  const rows = (files ?? []).map((f) => {
    const m = f.id ? meta.get(f.id) : undefined;
    const state = !m ? 'new' : f.lastModified > m.updated + 10_000 ? 'newer' : 'same';
    return { f, m, state };
  });
  const interesting = rows.filter((r) => r.state !== 'same');
  const shown = showAll ? rows : interesting;
  return (
    <div className="cloud-box linked">
      <div className="cloud-head">
        <b>☁ Cloud folder: “{sync.folder.name || 'linked folder'}”</b>
        <span className="small muted">
          {sync.status === 'reconnect'
            ? '— the browser needs your OK again'
            : sync.status === 'error'
              ? '— last save failed'
              : sync.at
                ? `— last saved ${new Date(sync.at).toLocaleTimeString()}`
                : ''}
        </span>
        <div className="spacer" />
        {sync.status === 'reconnect' && (
          <button className="primary" onClick={sync.onReconnect}>
            Reconnect
          </button>
        )}
        <button onClick={sync.onLink}>Change…</button>
        <button onClick={() => confirm('Stop saving projects to this folder? Files already there are kept.') && sync.onUnlink()}>Stop</button>
      </div>
      {sync.status !== 'reconnect' && (
        <>
          {err && <p className="small warn-text">Could not read the folder: {err}</p>}
          {files && (
            <p className="small muted">
              {files.length} project file{files.length === 1 ? '' : 's'} in the folder
              {interesting.length ? `; ${interesting.length} not in this browser or newer in the folder` : '; all up to date in this browser'}.{' '}
              {rows.length > 0 && (
                <button className="link small" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? 'show changes only' : 'show all'}
                </button>
              )}
            </p>
          )}
          {shown.length > 0 && (
            <div className="pm-list cloud-list">
              {shown.map(({ f, m, state }) => (
                <div key={f.name} className="pm-row">
                  <div className="pm-open" style={{ cursor: 'default' }}>
                    <span className="pm-name">{m?.name ?? f.name.replace(/\.shieldplan\.json$/i, '')}</span>
                    <span className="small muted">
                      {state === 'new' ? 'Not in this browser' : state === 'newer' ? 'Newer copy in the folder (edited on another computer?)' : 'Up to date'} ·
                      saved {new Date(f.lastModified).toLocaleString()} · {(f.size / 2 ** 20).toFixed(1)} MB
                    </span>
                  </div>
                  <button
                    className={state === 'same' ? '' : 'primary'}
                    onClick={async () => {
                      try {
                        sync.onOpenFile(await readFolderFile(f), state === 'newer');
                      } catch (e) {
                        setErr((e as Error).message);
                      }
                    }}
                  >
                    {state === 'newer' ? 'Load newer copy' : 'Open'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <p className="small muted">
        Each project is saved to the folder a few seconds after you change it; the cloud app uploads it. If the same project is edited on
        two computers at once, the last save wins.
      </p>
    </div>
  );
}
