import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BarriersPanel from './components/BarriersPanel';
import ChecklistPanel from './components/ChecklistPanel';
import { evaluateChecklist, isComplete, type GoTarget } from './checklist';
import DistancesPanel from './components/DistancesPanel';
import { PromptModal, type PromptRequest } from './components/Modal';
import PlanCanvas, { type Tool } from './components/PlanCanvas';
import ProjectPanel from './components/ProjectPanel';
import SourcesPanel from './components/SourcesPanel';
import Report from './components/Report';
import { pixelDistance } from './calc';
import { importFiles, parsePageList } from './imageImport';
import { newProject, newScatterMap, roomTypeInfo, uid } from './project';
import { deleteProject, downloadProject, duplicateProject, listProjects, loadLast, loadProject, readProjectFile, saveProject } from './storage';
import { History } from './history';
import { ProjectsModal } from './components/ProjectsModal';
import { chooseFolder, folderPermission, getFolder, reconnectFolder, removeFromFolder, unlinkFolder, writeToFolder } from './cloudSync';

type SyncState = { folder: FileSystemDirectoryHandle | null; status: 'off' | 'ok' | 'reconnect' | 'saving' | 'error'; msg?: string; at?: number };
import type { ImageKind, Point, Project, SourceRole } from './types';
import { LENGTH_UNITS, parseLength, type LengthUnit } from './units';

const COLORS = ['#dc2626', '#2563eb', '#059669', '#d97706', '#db2777', '#0891b2', '#65a30d', '#9333ea'];

type Tab = 'distances' | 'sources' | 'barriers' | 'checklist' | 'project';

export default function App() {
  const [project, setProject] = useState<Project>(newProject);
  const [loaded, setLoaded] = useState(false);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [tool, setToolRaw] = useState<Tool>('select');
  /** selection key: "m:<measurementId>", "b:<barrierId>" or "scale" */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [placing, setPlacing] = useState<{ sourceId: string; role: SourceRole } | null>(null);
  const [drawingBarrierId, setDrawingBarrierId] = useState<string | null>(null);
  const setTool = (t: Tool) => {
    setToolRaw(t);
    if (t !== 'place') setPlacing(null);
    if (t !== 'barrier') setDrawingBarrierId(null);
  };
  const lastMapValue = useRef('');
  const selectedId = selectedKey?.startsWith('m:') ? selectedKey.slice(2) : null;
  const setSelectedId = (id: string | null) => setSelectedKey(id ? `m:${id}` : null);
  const [tab, setTab] = useState<Tab>('distances');
  const [prompt, setPrompt] = useState<PromptRequest | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fitSignal, setFitSignal] = useState(0);
  const [showAuto, setShowAuto] = useState(true);
  const [focusBarrier, setFocusBarrier] = useState<{ id: string; n: number } | null>(null);
  const checklist = useMemo(() => evaluateChecklist(project), [project]);
  const clDone = checklist.filter((i) => isComplete(i.outcome)).length;
  const goTo = (t: GoTarget) => {
    setTab(t.tab);
    if ('barrierId' in t) setFocusBarrier((f) => ({ id: t.barrierId, n: (f?.n ?? 0) + 1 }));
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const openRef = useRef<HTMLInputElement>(null);

  // ---- project state with undo/redo ----
  const projectRef = useRef(project);
  const historyRef = useRef(new History<Project>());
  const [, setHistoryTick] = useState(0);
  const update = useCallback((fn: (p: Project) => Project) => {
    const prev = projectRef.current;
    const next = fn(prev);
    if (next === prev) return;
    historyRef.current.record(prev);
    projectRef.current = next;
    setProject(next);
    setHistoryTick((t) => t + 1);
  }, []);
  const stepHistory = (dir: 'undo' | 'redo') => {
    const h = historyRef.current;
    const p = dir === 'undo' ? h.undo(projectRef.current) : h.redo(projectRef.current);
    if (!p) return;
    projectRef.current = p;
    setProject(p);
    setHistoryTick((t) => t + 1);
    setSelectedKey(null);
  };
  /** Show a different project (history starts fresh). */
  const replaceProject = (p: Project) => {
    projectRef.current = p;
    historyRef.current.clear();
    setProject(p);
    setHistoryTick((t) => t + 1);
    setActiveImageId(p.images[0]?.id ?? null);
    setSelectedKey(null);
    setDrawingBarrierId(null);
    setToolRaw('select');
  };
  /** Save the open project first (autosave is debounced), then switch. */
  const switchTo = async (p: Project) => {
    try {
      await saveProject(projectRef.current);
    } catch {
      /* the toast from autosave covers storage errors */
    }
    await syncNow(projectRef.current);
    replaceProject(p);
    setLibraryTick((t) => t + 1);
  };
  const [showProjects, setShowProjects] = useState(false);

  // ---- cloud folder (iCloud Drive / OneDrive / Dropbox / Google Drive folder on this computer) ----
  const [sync, setSync] = useState<SyncState>({ folder: null, status: 'off' });
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const syncNow = async (p: Project) => {
    const { folder, status } = syncRef.current;
    if (!folder || (status !== 'ok' && status !== 'saving' && status !== 'error')) return;
    try {
      setSync((s) => ({ ...s, status: 'saving' }));
      await writeToFolder(folder, p);
      setSync((s) => ({ ...s, status: 'ok', msg: undefined, at: Date.now() }));
    } catch (e) {
      const perm = await folderPermission(folder).catch(() => 'denied' as const);
      setSync((s) => ({ ...s, status: perm === 'granted' ? 'error' : 'reconnect', msg: (e as Error).message }));
    }
  };
  useEffect(() => {
    getFolder().then(async (h) => {
      if (h) setSync({ folder: h, status: (await folderPermission(h).catch(() => 'prompt')) === 'granted' ? 'ok' : 'reconnect' });
    });
  }, []);
  /** Write every project in the library to the folder (after linking). */
  const syncAll = async (folder: FileSystemDirectoryHandle) => {
    await saveProject(projectRef.current).catch(() => {});
    for (const m of await listProjects()) {
      const p = m.id === projectRef.current.id ? projectRef.current : await loadProject(m.id);
      if (p) await writeToFolder(folder, p);
    }
    setSync({ folder, status: 'ok', at: Date.now() });
  };
  const linkFolder = async () => {
    try {
      const h = await chooseFolder();
      if (!h) return;
      setSync({ folder: h, status: 'saving' });
      await syncAll(h);
      setToast(`Projects are now saved to “${h.name}” as well.`);
      setLibraryTick((t) => t + 1);
    } catch (e) {
      setToast(`Could not use that folder: ${(e as Error).message}`);
    }
  };
  const reconnect = async () => {
    const h = syncRef.current.folder;
    if (!h) return;
    if (await reconnectFolder(h)) {
      setSync({ folder: h, status: 'ok' });
      syncRef.current = { folder: h, status: 'ok' };
      await syncNow(projectRef.current);
      setLibraryTick((t) => t + 1);
    }
  };
  /** Bring a project from a file (or the cloud folder) into the library and open it. */
  const importProject = async (incoming: Project, label: string, preferReplace = false) => {
    let p = incoming;
    const existing = (await listProjects()).find((m) => m.id === p.id);
    if (
      existing &&
      !preferReplace &&
      !confirm(`“${existing.name}” is already in your projects.\n\nOK: replace it with the version from ${label}.\nCancel: keep both (opens as a copy).`)
    )
      p = duplicateProject(p, ' (imported)');
    if (p.id === projectRef.current.id) replaceProject(p);
    else await switchTo(p);
    await saveProject(p);
    setLibraryTick((t) => t + 1);
  };
  const [libraryTick, setLibraryTick] = useState(0);

  // ---- load & autosave ----
  useEffect(() => {
    loadLast().then((p) => {
      if (p) replaceProject(p);
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => saveProject(project).catch(() => setToast('Autosave failed (browser storage full?) — export the project to keep it.')), 300);
    // the cloud folder gets a slower debounce: each write uploads the whole file
    const t2 = setTimeout(() => syncNow(project), 2500);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, loaded]);
  useEffect(() => {
    // save immediately when the tab is hidden or closed (the debounce may not have fired)
    const flush = () => {
      if (document.visibilityState !== 'hidden') return;
      saveProject(projectRef.current).catch(() => {});
      syncNow(projectRef.current);
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const ask = (r: Omit<PromptRequest, 'resolve'>) =>
    new Promise<string | null>((resolve) => setPrompt({ ...r, resolve }));

  const activeImage = project.images.find((i) => i.id === activeImageId) ?? project.images[0];

  // ---- image import ----
  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    const { images, errors } = await importFiles(files, async (count, name) => {
      const v = await ask({
        title: `“${name}” has ${count} pages`,
        message: 'Which pages should be imported? e.g. 1, 3-4',
        initial: '1',
        validate: (s) => (parsePageList(s, count).length ? null : `Enter page numbers between 1 and ${count}`),
      });
      return v === null ? null : parsePageList(v, count);
    });
    if (errors.length) setToast(errors.join(' '));
    if (images.length) {
      update((p) => ({ ...p, images: [...p.images, ...images] }));
      setActiveImageId(images[0].id);
      setTab('distances');
      if (!images[0].scale) setToast('Image added — set the scale next (Calibrate tool, C).');
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea')) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        addFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  // ---- keyboard shortcuts ----
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (prompt || showReport || showProjects) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        stepHistory(e.key === 'y' || e.key === 'Y' || e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if (e.key === 'v' || e.key === 'V') setTool('select');
      if (e.key === 'm' || e.key === 'M') setTool('measure');
      if (e.key === 'c' || e.key === 'C') setTool('calibrate');
      if (e.key === 'Escape' && (tool === 'place' || tool === 'barrier' || tool === 'mapAxis' || tool === 'mapPoint')) setTool('select');
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedKey) {
        if (selectedKey.startsWith('m:')) {
          const id = selectedKey.slice(2);
          update((p) => ({ ...p, measurements: p.measurements.filter((m) => m.id !== id) }));
        } else if (selectedKey.startsWith('mp:')) {
          const id = selectedKey.slice(3);
          update((p) => ({
            ...p,
            images: p.images.map((i) => (i.scatter ? { ...i, scatter: { ...i.scatter, points: i.scatter.points.filter((q) => q.id !== id) } } : i)),
          }));
        } else if (selectedKey.startsWith('b:')) {
          const id = selectedKey.slice(2);
          update((p) => ({ ...p, barriers: p.barriers.map((b) => (b.id === id ? { ...b, geometry: null } : b)) }));
        }
        setSelectedKey(null);
      }
    };
    window.addEventListener('keydown', kd);
    return () => window.removeEventListener('keydown', kd);
  });

  // ---- drawing ----
  const onLineDrawn = async (p1: Point, p2: Point) => {
    if (!activeImage) return;
    if (tool === 'mapAxis') {
      const id = activeImage.id;
      update((p) => ({
        ...p,
        images: p.images.map((i) => (i.id === id ? { ...i, scatter: { ...(i.scatter ?? newScatterMap()), origin: p1, axisEnd: p2 } } : i)),
      }));
      setToolRaw('mapPoint');
      setToast('Isocenter and table axis set. Now click points on the contours and enter each value (Esc when done).');
      return;
    }
    if (tool === 'barrier') {
      const bid = drawingBarrierId;
      if (!bid) return;
      const imageId = activeImage.id;
      update((p) => ({ ...p, barriers: p.barriers.map((b) => (b.id === bid ? { ...b, geometry: { imageId, p1, p2 } } : b)) }));
      setTool('select');
      setSelectedKey(`b:${bid}`);
      return;
    }
    if (tool === 'calibrate') {
      const unit = project.displayUnit;
      const v = await ask({
        title: 'Set scale',
        message: `How long is the line you just drew? (${Math.round(pixelDistance(p1, p2))} px). Any unit works: 12' 6", 150 in, 3.81 m…`,
        placeholder: unit === 'ft-in' ? `e.g. 12' 6"` : 'e.g. 3.81 m',
        validate: (s) => {
          const m = parseLength(s, unit);
          return m && m > 0 ? null : 'Could not read that length.';
        },
      });
      if (v === null) return;
      const lengthM = parseLength(v, unit)!;
      update((p) => ({
        ...p,
        images: p.images.map((i) => (i.id === activeImage.id ? { ...i, scale: { p1, p2, lengthM } } : i)),
      }));
      setTool('measure');
      setToast('Scale set. Now draw distances with the Measure tool.');
      return;
    }
    const n = project.measurements.length;
    const m = {
      id: uid(),
      imageId: activeImage.id,
      name: `Distance ${n + 1}`,
      p1,
      p2,
      color: COLORS[n % COLORS.length],
    };
    update((p) => ({ ...p, measurements: [...p.measurements, m] }));
    setSelectedId(m.id);
    setTab('distances');
  };

  const onPlacePoint = async (pt: Point) => {
    if (tool === 'mapPoint' && activeImage) {
      const id = activeImage.id;
      const unit = activeImage.scatter ? `${activeImage.scatter.valueUnit} ${activeImage.scatter.perUnit}` : '';
      const v = await ask({
        title: 'Contour value',
        message: `Value of the contour at this point (${unit}). Clicking several points on the same contour reuses the last value.`,
        initial: lastMapValue.current,
        validate: (x) => (parseFloat(x) > 0 ? null : 'Enter a positive number'),
      });
      if (v === null) return;
      lastMapValue.current = v;
      update((p) => ({
        ...p,
        images: p.images.map((i) =>
          i.id === id ? { ...i, scatter: { ...(i.scatter ?? newScatterMap()), points: [...(i.scatter?.points ?? []), { id: uid(), p: pt, value: parseFloat(v) }] } } : i,
        ),
      }));
      return;
    }
    if (!placing || !activeImage) return;
    const { sourceId, role } = placing;
    const imageId = activeImage.id;
    update((p) => ({
      ...p,
      sources: p.sources.map((s) =>
        s.id === sourceId
          ? { ...s, points: [...s.points.filter((x) => !(x.imageId === imageId && x.role === role)), { imageId, role, p: pt }] }
          : s,
      ),
    }));
    setTool('select');
  };

  /** Drag of any handle: "m:<id>:p1", "b:<id>:p2", "s:<sourceId>:<role>", "scale:p1" */
  const onMoveHandle = (key: string, pt: Point) => {
    const [kind, id, end] = key.split(':');
    if (kind === 'm')
      update((p) => ({ ...p, measurements: p.measurements.map((m) => (m.id === id ? { ...m, [end]: pt } : m)) }));
    else if (kind === 'b')
      update((p) => ({
        ...p,
        barriers: p.barriers.map((b) => (b.id === id && b.geometry ? { ...b, geometry: { ...b.geometry, [end]: pt } } : b)),
      }));
    else if (kind === 's' && activeImage)
      update((p) => ({
        ...p,
        sources: p.sources.map((s) =>
          s.id === id ? { ...s, points: s.points.map((x) => (x.imageId === activeImage.id && x.role === end ? { ...x, p: pt } : x)) } : s,
        ),
      }));
    else if ((kind === 'mo' || kind === 'ma' || kind === 'mp') && activeImage?.scatter) {
      const imgId = activeImage.id;
      update((p) => ({
        ...p,
        images: p.images.map((i) => {
          if (i.id !== imgId || !i.scatter) return i;
          const sc = i.scatter;
          if (kind === 'mo') return { ...i, scatter: { ...sc, origin: pt } };
          if (kind === 'ma') return { ...i, scatter: { ...sc, axisEnd: pt } };
          return { ...i, scatter: { ...sc, points: sc.points.map((q) => (q.id === id ? { ...q, p: pt } : q)) } };
        }),
      }));
    } else if (kind === 'scale' && activeImage?.scale) {
      const imgId = activeImage.id;
      update((p) => ({
        ...p,
        images: p.images.map((i) => (i.id === imgId && i.scale ? { ...i, scale: { ...i.scale, [id]: pt } } : i)),
      }));
    }
  };

  // ---- image management ----
  const renameImage = async () => {
    if (!activeImage) return;
    const v = await ask({ title: 'Rename image', initial: activeImage.name });
    if (v) update((p) => ({ ...p, images: p.images.map((i) => (i.id === activeImage.id ? { ...i, name: v } : i)) }));
  };
  const deleteImage = () => {
    if (!activeImage) return;
    const n = project.measurements.filter((m) => m.imageId === activeImage.id).length;
    if (!confirm(`Remove “${activeImage.name}”${n ? ` and its ${n} distance(s)` : ''}?`)) return;
    update((p) => ({
      ...p,
      images: p.images.filter((i) => i.id !== activeImage.id),
      measurements: p.measurements.filter((m) => m.imageId !== activeImage.id),
    }));
    setActiveImageId(project.images.find((i) => i.id !== activeImage.id)?.id ?? null);
  };


  return (
    <>
      <div className="app">
        <header className="topbar">
          <div className="brand">
            ShieldPlan <span className="muted small">NCRP 147 · {roomTypeInfo(project.roomType).short}</span>
          </div>
          <div className="spacer" />
          <button className={`cl-pill ${clDone === checklist.length ? 'ok' : ''}`} onClick={() => setTab('checklist')} title="Design checklist">
            ☑ Checklist {clDone}/{checklist.length}
          </button>
          <label className="unit-sel">
            Units
            <select value={project.displayUnit} onChange={(e) => update((p) => ({ ...p, displayUnit: e.target.value as LengthUnit }))}>
              {LENGTH_UNITS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
          <button className="hist-btn" disabled={!historyRef.current.canUndo} onClick={() => stepHistory('undo')} title="Undo (Ctrl+Z)">
            ↶
          </button>
          <button className="hist-btn" disabled={!historyRef.current.canRedo} onClick={() => stepHistory('redo')} title="Redo (Ctrl+Shift+Z / Ctrl+Y)">
            ↷
          </button>
          {sync.folder && (
            <button
              className={`sync-pill ${sync.status}`}
              onClick={() => (sync.status === 'reconnect' ? reconnect() : setShowProjects(true))}
              title={
                sync.status === 'reconnect'
                  ? `Click to let ShieldPlan save to “${sync.folder.name}” again (browsers ask after a restart)`
                  : sync.status === 'error'
                    ? `Could not save to “${sync.folder.name}”: ${sync.msg ?? ''}`
                    : `Projects are also saved to “${sync.folder.name}”${sync.at ? ` (last saved ${new Date(sync.at).toLocaleTimeString()})` : ''}`
              }
            >
              ☁ {sync.status === 'reconnect' ? 'Reconnect folder' : sync.status === 'error' ? 'Folder error' : sync.status === 'saving' ? 'Saving…' : 'Saved to folder'}
            </button>
          )}
          <button onClick={() => setShowProjects(true)} title="Open, start, duplicate or delete projects (saved in this browser)">
            Projects
          </button>
          <button onClick={() => downloadProject(project)} title="Download this project as a file (backup / send to someone)">
            Export
          </button>
          <button className="primary" onClick={() => setShowReport(true)}>
            Report
          </button>
          <input
            ref={openRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                await importProject(await readProjectFile(f), 'the file');
                setShowProjects(false);
                setToast(`Opened “${f.name}”.`);
              } catch (err) {
                setToast(`Could not open: ${(err as Error).message}`);
              }
            }}
          />
        </header>

        <main className="main">
          <section
            className={`workspace ${dragOver ? 'drag' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles([...e.dataTransfer.files]);
            }}
          >
            <div className="image-tabs">
              {project.images.map((img) => (
                <button
                  key={img.id}
                  className={`img-tab ${img.id === activeImage?.id ? 'active' : ''}`}
                  onClick={() => setActiveImageId(img.id)}
                  onDoubleClick={renameImage}
                  title="Double-click to rename"
                >
                  {img.name}
                  {!img.scale && <span className="dot" title="No scale set" />}
                </button>
              ))}
              <button className="img-tab add" onClick={() => fileRef.current?.click()}>
                ＋ Add image / PDF
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/*,.pdf,application/pdf"
                hidden
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = '';
                  addFiles(files);
                }}
              />
            </div>

            {activeImage ? (
              <>
                <div className="toolbar">
                  <ToolBtn t="select" cur={tool} set={setTool} label="Select / Pan" k="V" />
                  <ToolBtn t="calibrate" cur={tool} set={setTool} label="Set scale" k="C" />
                  <ToolBtn t="measure" cur={tool} set={setTool} label="Measure" k="M" />
                  <div className="sep" />
                  <select
                    value={activeImage.kind}
                    onChange={(e) =>
                      update((p) => ({
                        ...p,
                        images: p.images.map((i) =>
                          i.id === activeImage.id
                            ? { ...i, kind: e.target.value as ImageKind, scatter: e.target.value === 'scatter' ? (i.scatter ?? newScatterMap()) : i.scatter }
                            : i,
                        ),
                      }))
                    }
                    title="Drawing type"
                  >
                    <option value="plan">Floor plan</option>
                    <option value="elevation">Elevation</option>
                    <option value="section">Section</option>
                    <option value="scatter">Scatter map (vendor)</option>
                    <option value="other">Other</option>
                  </select>
                  <label className="toggle" title="Show automatic source → barrier distances on the drawing">
                    <input type="checkbox" checked={showAuto} onChange={(e) => setShowAuto(e.target.checked)} /> Auto distances
                  </label>
                  <button onClick={renameImage}>Rename</button>
                  <button onClick={deleteImage} className="danger">
                    Remove
                  </button>
                  <div className="spacer" />
                  <span className="muted small hint">
                    {tool === 'mapAxis'
                      ? 'Click the isocenter, then a point along the table axis (toward the couch).'
                      : tool === 'mapPoint'
                        ? 'Click a point on a contour line, then type its value. Esc when done.'
                        : tool === 'place' && placing
                      ? `Click to place ${project.sources.find((s) => s.id === placing.sourceId)?.name} ${placing.role} point. Esc = cancel.`
                      : tool === 'barrier'
                        ? `Draw the line for “${project.barriers.find((b) => b.id === drawingBarrierId)?.name}”. Snaps to points & lines (Alt = no snap). Esc = cancel.`
                        : tool === 'calibrate'
                      ? 'Draw a line over a known dimension (click–click or drag).'
                      : tool === 'measure'
                        ? activeImage.scale
                          ? 'Click start and end points. Shift = straight. Esc / right-click = cancel.'
                          : 'Set the scale first so lengths are real-world.'
                        : 'Drag to pan, scroll to zoom. Click a line to select it, drag ends or source markers to adjust. Delete removes it.'}
                  </span>
                </div>
                <PlanCanvas
                  project={project}
                  image={activeImage}
                  unit={project.displayUnit}
                  tool={tool}
                  drawColor={placing ? project.sources.find((s) => s.id === placing.sourceId)?.color : undefined}
                  selectedKey={selectedKey}
                  onSelect={setSelectedKey}
                  onLineDrawn={onLineDrawn}
                  onPlacePoint={onPlacePoint}
                  onMoveHandle={onMoveHandle}
                  fitSignal={fitSignal}
                  showAuto={showAuto}
                />
              </>
            ) : (
              <div className="empty-drop" onClick={() => fileRef.current?.click()}>
                <div className="big">Drop a floor plan, elevation or PDF here</div>
                <div className="muted">or click to browse · or paste a screenshot (Ctrl/⌘+V)</div>
                <div className="muted small">PNG, JPG, GIF, WebP, or PDF (choose pages). You can add more than one drawing.</div>
              </div>
            )}
          </section>

          <aside className="sidebar">
            <nav className="tabs">
              <button className={tab === 'distances' ? 'active' : ''} onClick={() => setTab('distances')}>
                Distances <span className="count">{project.measurements.length}</span>
              </button>
              <button className={tab === 'sources' ? 'active' : ''} onClick={() => setTab('sources')}>
                Sources <span className="count">{project.sources.length}</span>
              </button>
              <button className={tab === 'barriers' ? 'active' : ''} onClick={() => setTab('barriers')}>
                Barriers <span className="count">{project.barriers.length}</span>
              </button>
              <button className={tab === 'checklist' ? 'active' : ''} onClick={() => setTab('checklist')}>
                Checklist <span className={`count ${clDone === checklist.length ? 'ok' : ''}`}>{clDone}/{checklist.length}</span>
              </button>
              <button className={tab === 'project' ? 'active' : ''} onClick={() => setTab('project')}>
                Project
              </button>
            </nav>
            <div className="tab-body">
              {tab === 'distances' && (
                <DistancesPanel
                  project={project}
                  update={update}
                  activeImageId={activeImage?.id ?? null}
                  selectedId={selectedId}
                  onSelect={(id, imageId) => {
                    setSelectedId(id);
                    if (imageId !== activeImage?.id) {
                      setActiveImageId(imageId);
                      setFitSignal((s) => s + 1);
                    }
                  }}
                  onSetScale={() => setTool('calibrate')}
                />
              )}
              {tab === 'sources' && (
                <SourcesPanel
                  project={project}
                  update={update}
                  activeImage={activeImage}
                  placing={placing}
                  onMapTool={(imageId, t) => {
                    setActiveImageId(imageId);
                    setPlacing(null);
                    setDrawingBarrierId(null);
                    setToolRaw(t);
                  }}
                  onPlace={(sourceId, role) => {
                    setToolRaw('place');
                    setDrawingBarrierId(null);
                    setPlacing({ sourceId, role });
                  }}
                />
              )}
              {tab === 'barriers' && (
                <BarriersPanel
                  project={project}
                  update={update}
                  activeImageName={activeImage?.name ?? null}
                  drawingBarrierId={drawingBarrierId}
                  focus={focusBarrier}
                  onDrawBarrier={(id) => {
                    setToolRaw('barrier');
                    setPlacing(null);
                    setDrawingBarrierId(id);
                  }}
                />
              )}
              {tab === 'checklist' && <ChecklistPanel project={project} update={update} onGo={goTo} />}
              {tab === 'project' && <ProjectPanel project={project} update={update} />}
            </div>
          </aside>
        </main>
      </div>
      {showReport && <Report project={project} onClose={() => setShowReport(false)} />}
      {prompt && <PromptModal req={prompt} onClose={() => setPrompt(null)} />}
      {showProjects && (
        <ProjectsModal
          currentId={project.id}
          refresh={libraryTick}
          onClose={() => setShowProjects(false)}
          onNew={async () => {
            await switchTo(newProject());
            setShowProjects(false);
            setTab('distances');
          }}
          onOpen={async (id) => {
            const p = await loadProject(id);
            if (!p) return setToast('That project could not be loaded.');
            await switchTo(p);
            setShowProjects(false);
          }}
          onDuplicate={async (id) => {
            await saveProject(projectRef.current);
            const src = id === projectRef.current.id ? projectRef.current : await loadProject(id);
            if (!src) return;
            const copy = duplicateProject(src);
            await saveProject(copy);
            await switchTo(copy);
            setShowProjects(false);
            setToast('Copy created and opened.');
          }}
          onDelete={async (id) => {
            if (id === projectRef.current.id) {
              // switch away first so a pending autosave can't write the deleted project back
              const rest = (await listProjects()).filter((m) => m.id !== id);
              const next = rest.length ? await loadProject(rest[0].id) : null;
              replaceProject(next ?? newProject());
            }
            await deleteProject(id);
            if (syncRef.current.folder && syncRef.current.status === 'ok') await removeFromFolder(syncRef.current.folder, id).catch(() => {});
            setLibraryTick((t) => t + 1);
          }}
          onImport={() => openRef.current?.click()}
          sync={{
            folder: sync.folder,
            status: sync.status,
            at: sync.at,
            onLink: linkFolder,
            onReconnect: reconnect,
            onUnlink: async () => {
              await unlinkFolder();
              setSync({ folder: null, status: 'off' });
              setLibraryTick((t) => t + 1);
            },
            onOpenFile: async (p, replace) => {
              await importProject(p, 'the cloud folder', replace);
              setShowProjects(false);
            },
          }}
          onExport={() => downloadProject(projectRef.current)}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

function ToolBtn({ t, cur, set, label, k }: { t: Tool; cur: Tool; set: (t: Tool) => void; label: string; k: string }) {
  return (
    <button className={`tool ${cur === t ? 'active' : ''}`} onClick={() => set(t)} title={`${label} (${k})`}>
      {label} <kbd>{k}</kbd>
    </button>
  );
}
