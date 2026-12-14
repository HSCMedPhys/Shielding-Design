import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { newNmSource, newProject, uid } from '../project';
import type { MaterialId } from '../ncrp147';
import type { Barrier, Contribution, Project, Source } from '../types';

// Shared occupied point ("dose budgeting", Wendt, AAPM 2020; TG-108): barriers facing the same point share its
// design goal, Σ T_i·D_i(x_i) = P, split so the total weight of shielding is least.

const contrib = (sourceId: string, d: number): Contribution => ({
  id: uid(),
  label: 'γ',
  kind: 'secondary',
  sourceId,
  distribution: 'rad_all',
  U: 1,
  preshield: 'none',
  scatter: 'side',
  distance: { mode: 'manual', valueM: d, offsetM: 0 },
});
const barrier = (name: string, c: Contribution[], o: { point?: string; material?: MaterialId; T?: number; controlled?: boolean } = {}): Barrier => ({
  id: uid(),
  name,
  location: 'wall',
  adjacentArea: '',
  controlled: o.controlled ?? false,
  T: o.T ?? 1,
  material: o.material ?? 'lead',
  existing: [],
  contributions: c,
  geometry: null,
  notes: '',
  sharedPoint: o.point ?? null,
});

/** Two pure-exponential sources (HVL 5.11 mm and 0.234 mm of lead: "a lot like F-18 and Tc-99m"), each giving 4P. */
function wendt(point: string | null) {
  const p: Project = newProject();
  p.roomType = 'nm';
  p.patientsPerWeek = 10;
  const tvl = (hvl: number) => hvl * Math.log2(10);
  p.data.nm.nuclides.I131.layers.lead = { hvl1: 5.11, hvl2: 5.11, tvl1: tvl(5.11), tvl2: tvl(5.11) };
  p.data.nm.nuclides.Tc99m.layers.lead = { hvl1: 0.234, hvl2: 0.234, tvl1: tvl(0.234), tvl2: tvl(0.234) };
  const s1: Source = newNmSource('camera', 0);
  s1.nm = { ...s1.nm!, nuclide: 'I131' };
  const s2: Source = newNmSource('camera', 1);
  p.sources = [s1, s2];
  const P = p.data.designGoals.uncontrolled;
  // distance giving 4P unshielded
  const probe = (s: Source) => {
    const b = barrier('probe', [contrib(s.id, 1)]);
    p.barriers = [b];
    return computeBarrier(b, p).totalUnshielded!;
  };
  const d1 = Math.sqrt(probe(s1) / (4 * P));
  const d2 = Math.sqrt(probe(s2) / (4 * P));
  const b1 = barrier('Wall 1', [contrib(s1.id, d1)], { point: point ?? undefined });
  const b2 = barrier('Wall 2', [contrib(s2.id, d2)], { point: point ?? undefined });
  p.barriers = [b1, b2];
  return { p, b1, b2, P };
}

describe('shared occupied point', () => {
  it('without a shared point each barrier meets P alone, so the point gets 2P', () => {
    const { p, b1, b2, P } = wendt(null);
    const r1 = computeBarrier(b1, p);
    const r2 = computeBarrier(b2, p);
    expect(r1.shared).toBeFalsy();
    expect(r1.P).toBe(P);
    const sum = r1.contributions[0].shieldedKerma! + r2.contributions[0].shieldedKerma!;
    expect(sum / P).toBeCloseTo(2, 6);
  });

  it('with a shared point the doses add to P and the split is the least-lead optimum', () => {
    const { p, b1, b2, P } = wendt('Point A');
    const r1 = computeBarrier(b1, p);
    const r2 = computeBarrier(b2, p);
    expect(r1.errors).toEqual([]);
    expect(r1.shared!.label).toBe('Point A');
    expect(r1.P + r2.P).toBeCloseTo(P, 9);
    const sum = r1.contributions[0].shieldedKerma! + r2.contributions[0].shieldedKerma!;
    expect(sum / P).toBeCloseTo(1, 4);
    // Lagrange optimum for D_i = 4P·2^(−x/h_i): the dose behind each barrier is proportional to its HVL
    const h1 = 5.11;
    const h2 = 0.234;
    const x1 = h1 * Math.log2(4 / (h1 / (h1 + h2)));
    const x2 = h2 * Math.log2(4 / (h2 / (h1 + h2)));
    expect(r1.requiredMm!).toBeCloseTo(x1, 1);
    expect(r2.requiredMm!).toBeCloseTo(x2, 2);
    // less total lead than an equal split (each to P/2: 3 HVL each)
    expect(r1.requiredMm! + r2.requiredMm!).toBeLessThan(3 * (h1 + h2));
  });

  it('point names match ignoring case and spaces; a single barrier with a name is not a group', () => {
    const { p, b1, b2 } = wendt(null);
    b1.sharedPoint = ' corridor ';
    b2.sharedPoint = 'Corridor';
    expect(computeBarrier(b1, p).shared).toBeTruthy();
    b2.sharedPoint = null;
    const p2 = { ...p, barriers: [b1, b2] };
    expect(computeBarrier(b1, p2).shared).toBeFalsy();
  });

  it('an error in one barrier blocks the others at the point (fail safe)', () => {
    const { p, b1, b2 } = wendt('Point A');
    b2.T = 0;
    const r1 = computeBarrier(b1, p);
    expect(r1.ok).toBe(false);
    expect(r1.errors.join()).toMatch(/Shared occupied point "Point A".*Wall 2/);
  });

  it('barriers at one point must have the same occupancy factor (fail safe)', () => {
    const { p, b1, b2 } = wendt('Point A');
    b2.T = 0.25;
    const r1 = computeBarrier(b1, p);
    const r2 = computeBarrier(b2, p);
    expect(r1.ok).toBe(false);
    expect(r2.ok).toBe(false);
    expect(r1.errors.join()).toMatch(/same occupancy factor T/);
  });
  it('controlled and uncontrolled barriers cannot share a point', () => {
    const { p, b1, b2 } = wendt('Point A');
    b2.controlled = true;
    expect(computeBarrier(b1, p).errors.join()).toMatch(/must all be controlled or all uncontrolled/);
  });

  it('lead and concrete: the split weighs concrete by its lower areal density', () => {
    const { p, b1, b2, P } = wendt('Point A');
    b1.material = 'concrete';
    const r1 = computeBarrier(b1, p);
    const r2 = computeBarrier(b2, p);
    expect(r1.errors.concat(r2.errors)).toEqual([]);
    const sum = r1.contributions[0].shieldedKerma! + r2.contributions[0].shieldedKerma!;
    expect(sum / P).toBeCloseTo(1, 4);
  });
});
