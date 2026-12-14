// Manufacturer scatter (isodose) maps.
//
// A plot is digitized as points (position, kerma value) around the isocenter.
// Each point is converted to "kerma at 1 m" for its direction, f = K · r², assuming
// inverse-square fall-off along a ray from the isocenter. f is interpolated by angle
// relative to the table axis, so the map can be applied to the room at any distance:
//     K(point) = f(θ) / r²
// For each barrier the HIGHEST kerma point along the barrier line governs (with an
// anisotropic map that is not necessarily the closest point).

import type { PlanImage, Point, Project, ScatterMapData, Source } from './types';

const UNIT_TO_MGY: Record<ScatterMapData['valueUnit'], number> = { nGy: 1e-6, µGy: 1e-3, mGy: 1 };

function mppOf(img: PlanImage | undefined): number | null {
  if (!img?.scale) return null;
  const px = Math.hypot(img.scale.p2.x - img.scale.p1.x, img.scale.p2.y - img.scale.p1.y);
  return px > 0 && img.scale.lengthM > 0 ? img.scale.lengthM / px : null;
}

const norm = (a: number) => {
  while (a <= -Math.PI) a += 2 * Math.PI;
  while (a > Math.PI) a -= 2 * Math.PI;
  return a;
};

/** Signed angle (radians, −π..π) from the table-axis direction to the direction of p, both from the origin. */
export function angleFromAxis(p: Point, origin: Point, axisEnd: Point): number {
  const a = Math.atan2(axisEnd.y - origin.y, axisEnd.x - origin.x);
  const b = Math.atan2(p.y - origin.y, p.x - origin.x);
  return norm(b - a);
}

export interface AngularProfile {
  /** sorted by theta; f = kerma at 1 m in mGy per map unit */
  samples: { theta: number; f: number }[];
  view: ScatterMapData['view'];
  perUnit: string;
}

/** Build the angular "kerma at 1 m" profile of a digitized map, or explain what is missing. */
export function mapProfile(img: PlanImage): AngularProfile | { error: string } {
  const s = img.scatter;
  if (!s) return { error: `“${img.name}” is not set up as a scatter map.` };
  const k = mppOf(img);
  if (k === null) return { error: `Set the scale on scatter map “${img.name}”.` };
  if (!s.origin || !s.axisEnd) return { error: `Mark the isocenter and table axis on scatter map “${img.name}”.` };
  const raw: { theta: number; f: number }[] = [];
  for (const pt of s.points) {
    const r = Math.hypot(pt.p.x - s.origin.x, pt.p.y - s.origin.y) * k;
    if (r < 0.05 || !(pt.value > 0)) continue;
    const theta = angleFromAxis(pt.p, s.origin, s.axisEnd);
    const f = pt.value * UNIT_TO_MGY[s.valueUnit] * r * r;
    raw.push({ theta, f });
    if (s.mirrorLR) raw.push({ theta: norm(-theta), f });
    if (s.mirrorFB) raw.push({ theta: norm(Math.PI - theta), f });
    if (s.mirrorLR && s.mirrorFB) raw.push({ theta: norm(theta - Math.PI), f });
  }
  if (!raw.length) return { error: `Add contour points (with values) to scatter map “${img.name}”.` };
  // merge directions within 0.5°, keeping the higher (more conservative) value
  raw.sort((a, b) => a.theta - b.theta);
  const samples: { theta: number; f: number }[] = [];
  for (const r of raw) {
    const last = samples[samples.length - 1];
    if (last && Math.abs(r.theta - last.theta) < (0.5 * Math.PI) / 180) last.f = Math.max(last.f, r.f);
    else samples.push({ ...r });
  }
  return { samples, view: s.view, perUnit: s.perUnit };
}

/** Interpolate f(θ) linearly in angle, wrapping around ±180°. */
export function profileAt(prof: AngularProfile, theta: number): number {
  const s = prof.samples;
  if (s.length === 1) return s[0].f;
  theta = norm(theta);
  for (let i = 0; i < s.length; i++) {
    const a = s[i];
    const b = s[(i + 1) % s.length];
    const span = i === s.length - 1 ? b.theta + 2 * Math.PI - a.theta : b.theta - a.theta;
    let d = theta - a.theta;
    if (i === s.length - 1 && d < 0) d += 2 * Math.PI;
    if (d >= 0 && d <= span) return span === 0 ? Math.max(a.f, b.f) : a.f + ((b.f - a.f) * d) / span;
  }
  // theta before the first sample: it lies on the wrap segment (last -> first)
  const a = s[s.length - 1];
  const b = s[0];
  const span = b.theta + 2 * Math.PI - a.theta;
  const d = theta + 2 * Math.PI - a.theta;
  return a.f + ((b.f - a.f) * d) / span;
}

export const profileMax = (prof: AngularProfile) => Math.max(...prof.samples.map((x) => x.f));

const viewOf = (img: PlanImage | undefined): ScatterMapData['view'] =>
  img?.kind === 'elevation' || img?.kind === 'section' ? 'elevation' : 'plan';

export interface MapPointEval {
  /** unshielded air kerma at the point, mGy/week */
  kerma: number;
  warnings: string[];
}

export interface MapGoverning {
  from: Point;
  to: Point;
  /** drawn distance isocenter -> governing point, m */
  lengthM: number;
  /** unshielded kerma at the governing point (offset applied), mGy/week */
  kerma: number;
  thetaDeg: number | null;
  warnings: string[];
}

/**
 * Prepare a source's maps for evaluation on a given room drawing.
 * Returns an evaluator K(q, offset) in mGy/week, or an error.
 */
function prepare(source: Source, project: Project, roomImageId: string) {
  const room = project.images.find((i) => i.id === roomImageId);
  const k = mppOf(room);
  if (!room || k === null) return { error: 'The drawing with this barrier line has no scale set.' } as const;
  const iso = source.points.find((p) => p.imageId === roomImageId && p.role === 'patient')?.p;
  if (!iso) return { error: `Place “${source.name}” isocenter (● point) on drawing “${room.name}” (Sources tab).` } as const;
  const axis = source.points.find((p) => p.imageId === roomImageId && p.role === 'axis')?.p ?? null;
  const entries = (source.maps ?? []).filter((m) => m.imageId);
  if (!entries.length) return { error: `Assign a scatter map to “${source.name}” (Sources tab).` } as const;

  const warnings: string[] = [];
  const terms: { prof: AngularProfile; perWeek: number; name: string }[] = [];
  for (const m of entries) {
    const img = project.images.find((i) => i.id === m.imageId);
    if (!img) return { error: `A scatter map assigned to “${source.name}” was removed.` } as const;
    const prof = mapProfile(img);
    if ('error' in prof) return prof;
    if (!(m.perWeek != null && m.perWeek > 0)) return { error: `Enter the weekly workload for map “${img.name}” on “${source.name}”.` } as const;
    terms.push({ prof, perWeek: m.perWeek, name: img.name });
  }
  const view = viewOf(room);
  let use = terms.filter((t) => t.prof.view === view);
  let isotropicMax = false;
  if (!use.length) {
    use = terms;
    isotropicMax = true;
    warnings.push(
      `No ${view} scatter map for “${source.name}”; the maximum of its ${terms[0].prof.view} map(s) was applied in every direction (conservative).`,
    );
  } else if (!axis) {
    isotropicMax = true;
    warnings.push(`No table-axis (▶) point for “${source.name}” on “${room.name}”; the map maximum was applied in every direction (conservative).`);
  }
  const mirror = !!source.mapMirror;
  const evalAt = (q: Point, offsetM: number) => {
    const r = Math.hypot(q.x - iso.x, q.y - iso.y) * k + offsetM;
    if (r <= 0) return { kerma: Infinity, theta: null as number | null };
    let theta: number | null = null;
    let fsum = 0;
    for (const t of use) {
      let f: number;
      if (isotropicMax) f = profileMax(t.prof);
      else {
        theta = angleFromAxis(q, iso, axis!);
        if (mirror) theta = -theta;
        f = profileAt(t.prof, theta);
      }
      fsum += f * t.perWeek;
    }
    return { kerma: fsum / (r * r), theta };
  };
  return { iso, k, evalAt, warnings } as const;
}

/** Highest-kerma point along a barrier segment for a scatter-map source. */
export function mapGoverning(
  source: Source,
  project: Project,
  roomImageId: string,
  a: Point,
  b: Point,
  offsetM: number,
): MapGoverning | { error: string } {
  const prep = prepare(source, project, roomImageId);
  if ('error' in prep) return { error: prep.error as string };
  const { iso, k, evalAt, warnings } = prep;
  let best = { kerma: -1, q: a, theta: null as number | null };
  const N = 400;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const e = evalAt(q, offsetM);
    if (e.kerma > best.kerma) best = { kerma: e.kerma, q, theta: e.theta };
  }
  return {
    from: iso,
    to: best.q,
    lengthM: Math.hypot(best.q.x - iso.x, best.q.y - iso.y) * k,
    kerma: best.kerma,
    thetaDeg: best.theta === null ? null : (best.theta * 180) / Math.PI,
    warnings: [...warnings],
  };
}

/**
 * Kerma at a known distance with no direction (measured / typed distances):
 * uses the maximum of the source's plan maps (or any maps) — conservative.
 */
export function mapKermaAtDistance(source: Source, project: Project, distanceM: number): MapPointEval | { error: string } {
  const entries = (source.maps ?? []).filter((m) => m.imageId);
  if (!entries.length) return { error: `Assign a scatter map to “${source.name}” (Sources tab).` };
  let fsum = 0;
  for (const m of entries) {
    const img = project.images.find((i) => i.id === m.imageId);
    if (!img) return { error: `A scatter map assigned to “${source.name}” was removed.` };
    const prof = mapProfile(img);
    if ('error' in prof) return prof;
    if (!(m.perWeek != null && m.perWeek > 0)) return { error: `Enter the weekly workload for map “${img.name}” on “${source.name}”.` };
    fsum += profileMax(prof) * m.perWeek;
  }
  return {
    kerma: fsum / (distanceM * distanceM),
    warnings: ['Measured/typed distance has no direction, so the scatter-map maximum was applied (conservative). Use a barrier line for direction-dependent values.'],
  };
}
