import type { Barrier, Contribution, PlanImage, Point, Project, Source, SourceRole } from './types';
import { mapGoverning } from './scatterMap';

export function closestPointOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  if (L2 === 0) return { ...a };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

export function sourcePoint(s: Source, imageId: string, role: SourceRole): Point | null {
  return s.points.find((pt) => pt.imageId === imageId && pt.role === role)?.p ?? null;
}

/** The point a contribution's distance starts from: tube for primary (falling back to patient), patient for secondary. */
export function contributionOrigin(
  c: Contribution,
  s: Source,
  imageId: string,
): { p: Point; role: SourceRole; fallback: boolean } | null {
  if (c.kind === 'primary') {
    const t = sourcePoint(s, imageId, 'tube');
    if (t) return { p: t, role: 'tube', fallback: false };
    const pt = sourcePoint(s, imageId, 'patient');
    return pt ? { p: pt, role: 'patient', fallback: true } : null;
  }
  const pt = sourcePoint(s, imageId, 'patient');
  if (pt) return { p: pt, role: 'patient', fallback: false };
  const t = sourcePoint(s, imageId, 'tube');
  return t ? { p: t, role: 'tube', fallback: true } : null;
}

export interface AutoDistance {
  from: Point;
  to: Point;
  imageId: string;
  /** distance on the drawing (before offset), meters; null if image has no scale */
  lengthM: number | null;
  fallback: boolean;
  /** scatter-map sources: unshielded kerma at the governing point, mGy/week (offset applied) */
  mapKerma?: number;
  warnings?: string[];
  /** story-height mode: source height above this room's floor line, m (null if no scale) */
  sourceHeightM?: number | null;
}

/** The floor-to-floor height in use for a barrier, or null when it does not apply / is not set. */
export function storyHeight(b: Barrier): number | null {
  if (b.location !== 'floor' && b.location !== 'ceiling') return null;
  const H = b.storyHeightM;
  return H !== null && H !== undefined && H > 0 ? H : null;
}

/**
 * Story-height mode (floor/ceiling with a floor-to-floor height): turn the source's height h above this
 * room's floor into the distance to the floor of the adjacent room, before the NCRP 147 Sec. 4.2 offset.
 *  floor:   h + H   (H = floor-to-floor of the room below; offset −1.7 m then gives h + H − 1.7)
 *  ceiling: H − h   (H = floor-to-floor of this room;      offset +0.5 m then gives H − h + 0.5)
 * This is the geometry of AAPM TG-108 Examples 4 and 5 and NCRP 147 Sec. 4.2.
 */
export function storyDistance(b: Barrier, h: number): { valueM: number } | { error: string } {
  const H = storyHeight(b);
  if (H === null) return { valueM: h };
  if (b.location === 'floor') return { valueM: h + H };
  if (h >= H) return { error: `Source height above the floor (${h.toFixed(2)} m) is not below the floor-to-floor height (${H.toFixed(2)} m).` };
  return { valueM: H - h };
}

export function mpp(img: PlanImage | undefined): number | null {
  if (!img?.scale) return null;
  const px = Math.hypot(img.scale.p2.x - img.scale.p1.x, img.scale.p2.y - img.scale.p1.y);
  return px > 0 && img.scale.lengthM > 0 ? img.scale.lengthM / px : null;
}

/** Compute an automatic source→barrier distance, or an error message explaining what is missing. */
export function autoDistance(c: Contribution, b: Barrier, project: Project): AutoDistance | { error: string } {
  const s = project.sources.find((x) => x.id === c.sourceId);
  if (!s) return { error: 'Automatic distance needs a source (exam position) for this contribution.' };
  if (!b.geometry) return { error: `Draw the barrier line for "${b.name}" on a drawing (Draw line button).` };
  const g = b.geometry;
  const img = project.images.find((i) => i.id === g.imageId);
  if (!img) return { error: 'The drawing for this barrier line was removed — redraw it.' };
  const k = mpp(img);
  const H = storyHeight(b);
  // the point the vertical direction is judged from: the contribution's origin, or the source's patient point (maps)
  const o = contributionOrigin(c, s, g.imageId);
  let p1 = g.p1;
  let p2 = g.p2;
  let sourceHeightM: number | null | undefined;
  if (H !== null) {
    // Story-height mode: the line is this room's floor. Shift it by H, perpendicular to itself, to the floor of
    // the room below (away from the source) or of the room above (toward the source).
    const ref = o?.p ?? null;
    if (!ref) return { error: `Place "${s.name}" on drawing "${img.name}" (Sources tab).` };
    const foot = closestPointOnSegment(ref, g.p1, g.p2);
    const hPx = Math.hypot(ref.x - foot.x, ref.y - foot.y);
    sourceHeightM = k === null ? null : hPx * k;
    if (k !== null) {
      const dx = g.p2.x - g.p1.x;
      const dy = g.p2.y - g.p1.y;
      const L = Math.hypot(dx, dy);
      if (L === 0) return { error: `The barrier line for "${b.name}" has zero length — redraw it.` };
      let nx = -dy / L;
      let ny = dx / L;
      // n points from the line toward the source
      if ((ref.x - g.p1.x) * nx + (ref.y - g.p1.y) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      if (hPx * k < 1e-6) return { error: `"${s.name}" sits on the floor line of "${b.name}" — place it at its height above the floor.` };
      const sd = storyDistance(b, hPx * k);
      if ('error' in sd) return sd;
      const shift = (b.location === 'floor' ? -H : H) / k;
      p1 = { x: g.p1.x + nx * shift, y: g.p1.y + ny * shift };
      p2 = { x: g.p2.x + nx * shift, y: g.p2.y + ny * shift };
    }
  }
  if (s.method === 'map') {
    if (H !== null && k === null) return { error: 'The drawing with this barrier line has no scale set.' };
    const m = mapGoverning(s, project, g.imageId, p1, p2, c.distance.offsetM || 0);
    if ('error' in m) return m;
    return { from: m.from, to: m.to, imageId: g.imageId, lengthM: m.lengthM, fallback: false, mapKerma: m.kerma, warnings: m.warnings, sourceHeightM };
  }
  if (!o) return { error: `Place "${s.name}" on drawing "${img.name}" (Sources tab).` };
  const to = closestPointOnSegment(o.p, p1, p2);
  return {
    from: o.p,
    to,
    imageId: g.imageId,
    lengthM: k === null ? null : Math.hypot(to.x - o.p.x, to.y - o.p.y) * k,
    fallback: o.fallback,
    sourceHeightM,
  };
}
