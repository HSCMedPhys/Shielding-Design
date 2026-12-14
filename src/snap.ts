import { closestPointOnSegment } from './geometry';
import type { Point, Project } from './types';

export interface SnapTargets {
  points: { p: Point; key: string; owner: string }[];
  segments: { a: Point; b: Point; owner: string }[];
}

/** Collect snappable points (endpoints, source markers) and segments (lines) on one drawing. */
export function snapTargets(project: Project, imageId: string): SnapTargets {
  const points: SnapTargets['points'] = [];
  const segments: SnapTargets['segments'] = [];
  const img = project.images.find((i) => i.id === imageId);
  if (img?.scale) {
    points.push({ p: img.scale.p1, key: 'scale:p1', owner: 'scale' }, { p: img.scale.p2, key: 'scale:p2', owner: 'scale' });
  }
  for (const m of project.measurements) {
    if (m.imageId !== imageId) continue;
    const owner = `m:${m.id}`;
    points.push({ p: m.p1, key: `${owner}:p1`, owner }, { p: m.p2, key: `${owner}:p2`, owner });
    segments.push({ a: m.p1, b: m.p2, owner });
  }
  for (const b of project.barriers) {
    if (b.geometry?.imageId !== imageId) continue;
    const owner = `b:${b.id}`;
    points.push({ p: b.geometry.p1, key: `${owner}:p1`, owner }, { p: b.geometry.p2, key: `${owner}:p2`, owner });
    segments.push({ a: b.geometry.p1, b: b.geometry.p2, owner });
  }
  for (const s of project.sources) {
    for (const pt of s.points) {
      if (pt.imageId !== imageId) continue;
      const key = `s:${s.id}:${pt.role}`;
      points.push({ p: pt.p, key, owner: key });
    }
  }
  return { points, segments };
}

export interface SnapResult {
  p: Point;
  kind: 'point' | 'line' | null;
}

/**
 * Snap p to the nearest endpoint/marker within `tol` (image units); failing that,
 * to the nearest point on a line. Items whose owner is `excludeOwner` are ignored
 * (so a line being edited doesn't snap to itself).
 */
export function snapPoint(p: Point, t: SnapTargets, tol: number, excludeOwner?: string): SnapResult {
  let best: Point | null = null;
  let bestD = tol;
  for (const q of t.points) {
    if (q.owner === excludeOwner) continue;
    const d = Math.hypot(q.p.x - p.x, q.p.y - p.y);
    if (d <= bestD) {
      best = q.p;
      bestD = d;
    }
  }
  if (best) return { p: { ...best }, kind: 'point' };
  let lineBest: Point | null = null;
  bestD = tol * 0.8;
  for (const s of t.segments) {
    if (s.owner === excludeOwner) continue;
    const c = closestPointOnSegment(p, s.a, s.b);
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d <= bestD) {
      lineBest = c;
      bestD = d;
    }
  }
  if (lineBest) return { p: lineBest, kind: 'line' };
  return { p, kind: null };
}
