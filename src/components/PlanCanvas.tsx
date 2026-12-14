import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { pixelDistance } from '../calc';
import { mpp } from '../geometry';
import { snapPoint, snapTargets, type SnapResult } from '../snap';
import type { PlanImage, Point, Project } from '../types';
import { formatLength, type LengthUnit } from '../units';
import Overlay, { DimensionLine } from './Annotations';

export type Tool = 'select' | 'measure' | 'calibrate' | 'barrier' | 'place' | 'mapAxis' | 'mapPoint';

interface Props {
  project: Project;
  image: PlanImage;
  unit: LengthUnit;
  tool: Tool;
  /** color of the line/marker being drawn or placed */
  drawColor?: string;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onLineDrawn: (p1: Point, p2: Point) => void;
  onPlacePoint: (p: Point) => void;
  onMoveHandle: (key: string, p: Point) => void;
  fitSignal: number;
  showAuto: boolean;
}

interface View {
  x: number;
  y: number;
  k: number;
}

const SNAP_PX = 10;

/** The fixed "other end" of a line whose endpoint handle is being dragged (for Shift-straightening). */
function otherEnd(project: Project, image: PlanImage, key: string): Point | null {
  const [kind, id, end] = key.split(':');
  const pick = (a: Point, b: Point) => (end === 'p1' ? b : a);
  if (kind === 'm') {
    const m = project.measurements.find((x) => x.id === id);
    return m ? pick(m.p1, m.p2) : null;
  }
  if (kind === 'b') {
    const g = project.barriers.find((x) => x.id === id)?.geometry;
    return g ? pick(g.p1, g.p2) : null;
  }
  if (kind === 'scale' && image.scale) return id === 'p1' ? image.scale.p2 : image.scale.p1;
  if (kind === 'ma') return image.scatter?.origin ?? null;
  return null;
}

function ownerOf(key: string): string {
  const parts = key.split(':');
  return parts[0] === 's' ? key : parts[0] === 'scale' ? 'scale' : `${parts[0]}:${parts[1]}`;
}

export default function PlanCanvas(props: Props) {
  const { project, image, unit, tool, drawColor, selectedKey, onSelect, onLineDrawn, onPlacePoint, onMoveHandle, fitSignal, showAuto } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [draft, setDraft] = useState<{ p1: Point; p2: Point } | null>(null);
  const [cursor, setCursor] = useState<SnapResult | null>(null);
  const [panning, setPanning] = useState(false);
  const drag = useRef<
    | { type: 'pan'; sx: number; sy: number; vx: number; vy: number }
    | { type: 'handle'; key: string }
    | { type: 'draw'; sx: number; sy: number }
    | null
  >(null);
  const spaceDown = useRef(false);

  const targets = useMemo(() => snapTargets(project, image.id), [project, image.id]);

  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const k = Math.min(size.w / image.width, size.h / image.height) * 0.95;
    setView({ k, x: image.width / 2 - size.w / 2 / k, y: image.height / 2 - size.h / 2 / k });
  }, [image.width, image.height, size.w, size.h]);

  const lastFit = useRef('');
  useEffect(() => {
    const key = `${image.id}|${fitSignal}`;
    if (lastFit.current !== key && size.w > 0) {
      lastFit.current = key;
      fit();
    }
  }, [image.id, fitSignal, fit, size.w]);

  useEffect(() => setDraft(null), [tool, image.id]);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDraft(null);
      if (e.code === 'Space' && !(e.target as HTMLElement).closest('input,textarea,select')) spaceDown.current = true;
    };
    const ku = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown.current = false;
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  useEffect(() => {
    const el = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      setView((v) => {
        const k = Math.min(40, Math.max(0.02, v.k * Math.exp(-e.deltaY * 0.0015)));
        const ix = v.x + sx / v.k;
        const iy = v.y + sy / v.k;
        return { k, x: ix - sx / k, y: iy - sy / k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const toImage = (e: { clientX: number; clientY: number }): Point => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: view.x + (e.clientX - r.left) / view.k, y: view.y + (e.clientY - r.top) / view.k };
  };

  const ortho = (p1: Point, p2: Point): Point =>
    Math.abs(p2.x - p1.x) > Math.abs(p2.y - p1.y) ? { x: p2.x, y: p1.y } : { x: p1.x, y: p2.y };

  /** Apply Shift-straightening (relative to `anchor`) and snapping (unless Alt is held). */
  const resolve = (e: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean }, anchor: Point | null, exclude?: string): SnapResult => {
    let p = toImage(e);
    if (e.shiftKey && anchor) p = ortho(anchor, p);
    if (e.altKey) return { p, kind: null };
    const s = snapPoint(p, targets, SNAP_PX / view.k, exclude);
    // a line-snap would break the straight constraint, so only accept point snaps when Shift is held
    if (e.shiftKey && anchor && s.kind === 'line') return { p, kind: null };
    return s;
  };

  const finish = (p1: Point, p2: Point) => {
    setDraft(null);
    if (pixelDistance(p1, p2) * view.k < 4) return;
    onLineDrawn(p1, p2);
  };

  const isDrawTool = tool === 'measure' || tool === 'calibrate' || tool === 'barrier' || tool === 'mapAxis';
  const isPlaceTool = tool === 'place' || tool === 'mapPoint';

  const onPointerDown = (e: React.PointerEvent) => {
    svgRef.current!.setPointerCapture(e.pointerId);
    const hit = (e.target as Element).closest('[data-hit]')?.getAttribute('data-hit') ?? null;
    if (e.button === 1 || spaceDown.current) {
      drag.current = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      setPanning(true);
      return;
    }
    if (e.button !== 0) return;
    if (tool === 'select') {
      if (hit?.startsWith('handle|')) {
        drag.current = { type: 'handle', key: hit.slice(7) };
        return;
      }
      if (hit?.startsWith('select|')) {
        onSelect(hit.slice(7));
        return;
      }
      onSelect(null);
      drag.current = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      setPanning(true);
      return;
    }
    if (isPlaceTool) {
      onPlacePoint(tool === 'mapPoint' ? toImage(e) : resolve(e, null).p);
      return;
    }
    if (draft) {
      finish(draft.p1, resolve(e, draft.p1).p);
      drag.current = null;
    } else {
      const p = resolve(e, null).p;
      setDraft({ p1: p, p2: p });
      drag.current = { type: 'draw', sx: e.clientX, sy: e.clientY };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d?.type === 'pan') {
      setView((v) => ({ ...v, x: d.vx - (e.clientX - d.sx) / v.k, y: d.vy - (e.clientY - d.sy) / v.k }));
      return;
    }
    if (d?.type === 'handle') {
      const r = resolve(e, otherEnd(project, image, d.key), ownerOf(d.key));
      setCursor(r);
      onMoveHandle(d.key, r.p);
      return;
    }
    const r = resolve(e, draft?.p1 ?? null);
    setCursor(r);
    if (draft) setDraft({ p1: draft.p1, p2: r.p });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (d?.type === 'handle') setCursor(null);
    if (d?.type === 'draw' && draft && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) {
      finish(draft.p1, resolve(e, draft.p1).p);
    }
  };

  const px = 1 / view.k;
  const k = mpp(image);
  const draftLabel = draft
    ? k !== null && tool !== 'calibrate'
      ? formatLength(pixelDistance(draft.p1, draft.p2) * k, unit)
      : `${Math.round(pixelDistance(draft.p1, draft.p2))} px`
    : '';
  const lineColor = tool === 'calibrate' ? '#7c3aed' : tool === 'barrier' ? '#b45309' : tool === 'mapAxis' ? '#be185d' : (drawColor ?? '#dc2626');
  const showCursor = cursor && (tool !== 'select' || drag.current?.type === 'handle');

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        viewBox={`${view.x} ${view.y} ${size.w / view.k} ${size.h / view.k}`}
        style={{ cursor: tool === 'select' ? (panning ? 'grabbing' : 'default') : 'crosshair', display: 'block', touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setCursor(null)}
        onContextMenu={(e) => {
          e.preventDefault();
          setDraft(null);
        }}
      >
        <image href={image.src} x={0} y={0} width={image.width} height={image.height} style={{ imageRendering: view.k > 2 ? 'pixelated' : 'auto' }} />
        <rect x={0} y={0} width={image.width} height={image.height} fill="none" stroke="#94a3b8" strokeWidth={px} />
        <Overlay project={project} image={image} unit={unit} px={px} selectedKey={selectedKey} interactive={tool === 'select'} showAuto={showAuto} />
        {draft &&
          (tool === 'barrier' ? (
            <line x1={draft.p1.x} y1={draft.p1.y} x2={draft.p2.x} y2={draft.p2.y} stroke="#f59e0b" strokeOpacity={0.6} strokeWidth={9 * px} strokeLinecap="round" />
          ) : null)}
        {draft && <DimensionLine p1={draft.p1} p2={draft.p2} color={lineColor} dashed={tool === 'calibrate'} px={px} label={draftLabel} />}
        {showCursor && (
          <g pointerEvents="none">
            {cursor.kind === 'point' && <rect x={cursor.p.x - 6 * px} y={cursor.p.y - 6 * px} width={12 * px} height={12 * px} fill="none" stroke="#16a34a" strokeWidth={2 * px} />}
            {cursor.kind === 'line' && (
              <path d={`M${cursor.p.x - 6 * px} ${cursor.p.y + 6 * px} L${cursor.p.x + 6 * px} ${cursor.p.y - 6 * px} M${cursor.p.x - 6 * px} ${cursor.p.y - 6 * px} L${cursor.p.x + 6 * px} ${cursor.p.y + 6 * px}`} stroke="#16a34a" strokeWidth={2 * px} />
            )}
            {(isDrawTool || isPlaceTool) && (
              <g stroke="#0f172a" strokeWidth={px} opacity={0.6}>
                <line x1={cursor.p.x - 10 * px} y1={cursor.p.y} x2={cursor.p.x + 10 * px} y2={cursor.p.y} />
                <line x1={cursor.p.x} y1={cursor.p.y - 10 * px} x2={cursor.p.x} y2={cursor.p.y + 10 * px} />
              </g>
            )}
          </g>
        )}
      </svg>
      <div className="canvas-hud">
        <button onClick={() => setView((v) => zoomAt(v, size, 1.25))} title="Zoom in">＋</button>
        <button onClick={() => setView((v) => zoomAt(v, size, 0.8))} title="Zoom out">－</button>
        <button onClick={fit} title="Fit to window">Fit</button>
        <span>{Math.round(view.k * 100)}%</span>
        {cursor?.kind && <span className="snap-tag">snap: {cursor.kind === 'point' ? 'point' : 'on line'}</span>}
      </div>
    </div>
  );
}

function zoomAt(v: View, size: { w: number; h: number }, f: number): View {
  const k = Math.min(40, Math.max(0.02, v.k * f));
  const cx = v.x + size.w / 2 / v.k;
  const cy = v.y + size.h / 2 / v.k;
  return { k, x: cx - size.w / 2 / k, y: cy - size.h / 2 / k };
}
