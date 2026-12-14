import { describe, expect, it } from 'vitest';
import { computeBarrier } from '../calc';
import { newCtSource, newProject, uid } from '../project';
import type { DistributionId, MaterialId } from '../ncrp147';
import type { Barrier, Contribution, Project } from '../types';

// Regression tests: the worked examples in NCRP Report No. 147, Section 5.
// NCRP read most answers off its transmission graphs, so they are matched to the precision printed.

type C = Partial<Contribution> & { d: number; distribution: DistributionId };
function contrib({ d, ...c }: C): Contribution {
  return {
    id: uid(),
    label: c.label ?? c.distribution,
    kind: c.kind ?? 'secondary',
    sourceId: c.sourceId ?? null,
    distribution: c.distribution,
    U: c.U ?? 1,
    preshield: c.preshield ?? 'none',
    scatter: c.scatter ?? 'side',
    outsidePrimary: c.outsidePrimary,
    distance: { mode: 'manual', valueM: d, offsetM: 0 },
  };
}
function solve(N: number, contributions: Contribution[], o: { material?: MaterialId; T?: number; controlled?: boolean; project?: Project } = {}) {
  const p = o.project ?? newProject();
  p.patientsPerWeek = N;
  const b: Barrier = {
    id: uid(),
    name: 'test',
    location: 'wall',
    adjacentArea: '',
    controlled: o.controlled ?? false,
    T: o.T ?? 1,
    material: o.material ?? 'lead',
    existing: [],
    contributions,
    geometry: null,
    notes: '',
  };
  p.barriers = [b];
  const r = computeBarrier(b, p);
  expect(r.ok).toBe(true);
  return r;
}
const net = (r: ReturnType<typeof solve>) => r.requiredMm!;

describe('NCRP 147 Section 5 worked examples', () => {
  it('5.1 cardiac angiography: 25 pts/wk, 4 m, uncontrolled -> 1.3 mm lead (1/16")', () => {
    const r = solve(25, [contrib({ distribution: 'cardiac_angio', scatter: 'fwdBack', d: 4 })]);
    expect(r.totalUnshielded!).toBeCloseTo(5.9, 1);
    expect(r.requiredB!).toBeCloseTo(3.4e-3, 4);
    expect(net(r)).toBeCloseTo(1.3, 1);
    expect(r.recommendation!.label).toMatch(/1\/16"/);
  });

  it('5.2 dedicated chest unit, primary: 300 pts/wk, 3 m -> 2.2 mm total, 1.4 mm with preshielding', () => {
    const total = solve(300, [contrib({ kind: 'primary', distribution: 'chest_room', d: 3 })]);
    expect(total.totalUnshielded!).toBeCloseTo(40, 0);
    expect(net(total)).toBeCloseTo(2.2, 1);
    const withPre = solve(300, [contrib({ kind: 'primary', distribution: 'chest_room', preshield: 'bucky', d: 3 })]);
    // NCRP rounds the total to 2.2 mm before subtracting 0.85 mm (-> 1.4); the exact difference is 1.3 mm
    expect(net(withPre)).toBeCloseTo(net(total) - 0.85, 6);
  });

  it('5.2 dedicated chest unit, secondary wall: 2.1 m -> 0.42 mm lead', () => {
    const r = solve(300, [contrib({ distribution: 'chest_room', d: 2.1 })]);
    expect(net(r)).toBeCloseTo(0.42, 2);
  });

  it('5.3.1 rad room floor, primary (U = 1): 125 pts/wk, 4.1 m -> 107 mm concrete total, 35 mm with preshielding', () => {
    const total = solve(125, [contrib({ kind: 'primary', distribution: 'rad_floor_other', d: 4.1 })], { material: 'concrete' });
    expect(net(total)).toBeGreaterThan(105);
    expect(net(total)).toBeLessThan(109);
    const r = solve(125, [contrib({ kind: 'primary', distribution: 'rad_floor_other', preshield: 'bucky', d: 4.1 })], { material: 'concrete' });
    expect(net(r)).toBeGreaterThan(33);
    expect(net(r)).toBeLessThan(37);
  });

  it('5.3.1 rad room floor, secondary: 3 m -> 33 mm concrete', () => {
    const r = solve(125, [contrib({ distribution: 'rad_all', d: 3 })], { material: 'concrete' });
    expect(r.requiredB! / 4.3e-2).toBeCloseTo(1, 1); // NCRP rounds K to 0.47 first
    expect(Math.abs(net(r) - 33)).toBeLessThan(1.5);
  });

  it('5.3.2 rad room ceiling: 2.7 m, fwd/back -> 44 mm concrete', () => {
    const r = solve(125, [contrib({ distribution: 'rad_all', scatter: 'fwdBack', d: 2.7 })], { material: 'concrete' });
    expect(r.totalUnshielded!).toBeCloseTo(0.84, 2);
    expect(Math.abs(net(r) - 44)).toBeLessThan(1.5);
  });

  it('5.3.3 chest-bucky wall (staff rest room, T = 1/5): primary 0.45 mm governs -> 1/32" for the whole wall', () => {
    const contributions = [
      contrib({ kind: 'primary', distribution: 'rad_chest_bucky', preshield: 'bucky', d: 2.5, label: 'primary' }),
      contrib({ distribution: 'rad_floor_other', d: 4.5, label: 'over-table secondary' }),
      contrib({ distribution: 'rad_chest_bucky', d: 0.8, outsidePrimary: true, label: 'chest patient secondary' }),
    ];
    const r = solve(125, contributions, { T: 1 / 5 });
    expect(r.zones).not.toBeNull();
    expect(r.zones!.primaryMm).toBeCloseTo(0.45, 1);
    // NCRP: 0.35 mm conservatively, 0.3 mm with each source's own distribution and location
    expect(r.zones!.secondaryMm).toBeGreaterThan(0.25);
    expect(r.zones!.secondaryMm).toBeLessThan(0.4);
    expect(r.zones!.governing).toBe('primary');
    expect(r.recommendation!.label).toMatch(/1\/32"/);
    // without the zone split the chest-patient scatter is added to the primary-beam area
    const merged = solve(125, contributions.map((c) => ({ ...c, outsidePrimary: false })), { T: 1 / 5 });
    expect(merged.zones).toBeNull();
    expect(merged.requiredMm!).toBeGreaterThan(r.requiredMm!);
  });

  it('5.3.5 cross-table wall: primary (U = 0.09, cassette preshielding) + table secondary -> under 0.8 mm (1/32")', () => {
    const prim = contrib({ kind: 'primary', distribution: 'rad_floor_other', U: 0.09, preshield: 'crossTable', d: 2.8 });
    const alone = solve(125, [prim]);
    expect(alone.totalUnshielded!).toBeCloseTo(7.5, 1);
    expect(net(alone)).toBeCloseTo(0.6, 1);
    const r = solve(125, [prim, contrib({ distribution: 'rad_floor_other', d: 2 })]);
    expect(net(r)).toBeGreaterThan(0.6);
    expect(net(r)).toBeLessThan(0.8);
    expect(r.recommendation!.label).toMatch(/1\/32"/);
  });

  it('5.3.6 control booth (controlled): 1.8 m -> 0.27 mm lead', () => {
    const r = solve(125, [contrib({ distribution: 'rad_all', d: 1.8 })], { controlled: true });
    expect(r.requiredB! / 7.7e-2).toBeCloseTo(1, 1); // NCRP rounds K to 1.3 first
    expect(net(r)).toBeCloseTo(0.27, 2);
  });

  it('5.5 mammography: 150 pts/wk, 2.1 m -> 9.8 mm gypsum wall; corridor door (T = 1/8) -> 41 mm wood', () => {
    const wall = solve(150, [contrib({ distribution: 'mammo', d: 2.1 })], { material: 'gypsum' });
    expect(wall.totalUnshielded!).toBeCloseTo(1.2, 1);
    expect(Math.abs(net(wall) - 9.8)).toBeLessThan(0.5);
    const door = solve(150, [contrib({ distribution: 'mammo', d: 2.1 })], { material: 'wood', T: 1 / 8 });
    expect(Math.abs(net(door) - 41)).toBeLessThan(2);
  });

  it('5.6.1 CT (DLP method): 150 body + 30 head/wk, 40% with contrast, 3 m -> 5.2 mGy/wk, 1.5 mm lead', () => {
    const p = newProject();
    const s = newCtSource(0);
    s.ct = { headPerWeek: 30, bodyPerWeek: 150, dlpHead: null, dlpBody: null, contrast: true };
    p.sources = [s];
    const r = solve(0, [contrib({ distribution: 'rad_all', sourceId: s.id, d: 3 })], { project: p });
    // NCRP rounds the per-procedure kerma (0.28, 0.15 mGy) before summing -> 5.2; exact = 5.12
    expect(r.totalUnshielded!).toBeCloseTo(5.124, 3);
    expect(r.requiredB! / 3.9e-3).toBeCloseTo(1, 1);
    expect(net(r)).toBeCloseTo(1.5, 1);
  });
});
