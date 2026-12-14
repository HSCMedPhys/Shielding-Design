import { describe, expect, it } from 'vitest';
import { computeBarrier, recommend, thicknessForTransmission, transmission } from '../calc';
import { newBarrier, newProject, uid } from '../project';
import type { Project } from '../types';

const leadSec = { alpha: 2.298, beta: 17.38, gamma: 0.6193 }; // Rad Room (all barriers), secondary, lead

describe('Archer model', () => {
  it('B(0) = 1 and decreases with thickness', () => {
    expect(transmission(0, leadSec)).toBe(1);
    expect(transmission(1, leadSec)).toBeLessThan(transmission(0.5, leadSec));
  });
  it('inverse round-trips', () => {
    for (const x of [0.1, 0.5, 1, 2, 3.5]) {
      expect(thicknessForTransmission(transmission(x, leadSec), leadSec)).toBeCloseTo(x, 9);
    }
  });
  it('B >= 1 needs no shielding', () => {
    expect(thicknessForTransmission(1.5, leadSec)).toBe(0);
  });
});

function projWithManual(distM: number): Project {
  const p = newProject();
  p.patientsPerWeek = 100;
  const b = newBarrier('secondaryWall', 1);
  b.contributions[0].distance = { mode: 'manual', valueM: distM, offsetM: 0 };
  p.barriers = [b];
  return p;
}

describe('barrier calculation', () => {
  it('single secondary contribution matches closed-form NCRP 147 equation', () => {
    const p = projWithManual(3);
    const b = p.barriers[0];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    // B = P d^2 / (Ksec1 N T) with P = 0.02, Ksec1 = 3.4e-2, N=100, T=1, d=3
    const B = (0.02 * 9) / (3.4e-2 * 100 * 1);
    expect(r.requiredB).toBeCloseTo(B, 12);
    expect(r.requiredMm!).toBeCloseTo(thicknessForTransmission(B, leadSec), 6);
  });

  it('primary with preshielding subtracts x_pre (same material)', () => {
    const p = newProject();
    p.patientsPerWeek = 100;
    const b = newBarrier('chestWall', 1);
    b.contributions = [b.contributions[0]]; // primary only
    b.contributions[0].distance = { mode: 'manual', valueM: 2, offsetM: 0.3 };
    p.barriers = [b];
    const r = computeBarrier(b, p);
    const fit = p.data.distributions.rad_chest_bucky.primaryFit.lead!;
    const B = (0.02 * 2.3 * 2.3) / (2.3 * 1 * 100 * 1);
    expect(r.requiredMm!).toBeCloseTo(thicknessForTransmission(B, fit) - 0.85, 6);
  });

  it('multiple contributions need more than either alone and meet P exactly', () => {
    const p = newProject();
    p.patientsPerWeek = 150;
    const b = newBarrier('chestWall', 1);
    b.contributions.forEach((c) => (c.distance = { mode: 'manual', valueM: 2.5, offsetM: 0.3 }));
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    const sum = r.contributions.reduce((s, c) => s + c.shieldedKerma!, 0);
    expect(sum * b.T).toBeCloseTo(r.P, 9);
    for (const c of b.contributions) {
      const single = computeBarrier({ ...b, contributions: [c] }, p);
      expect(r.requiredMm!).toBeGreaterThanOrEqual(single.requiredMm!);
    }
  });

  it('existing concrete reduces required lead', () => {
    const p = projWithManual(2);
    const b = p.barriers[0];
    const before = computeBarrier(b, p).requiredMm!;
    b.existing = [{ id: uid(), material: 'concrete', mm: 100, note: '' }];
    const after = computeBarrier(b, p).requiredMm!;
    expect(after).toBeLessThan(before);
  });

  it('reports missing inputs instead of computing', () => {
    const p = projWithManual(2);
    p.patientsPerWeek = null;
    const r = computeBarrier(p.barriers[0], p);
    expect(r.ok).toBe(false);
    expect(r.requiredMm).toBeNull();
  });
});

describe('recommendations', () => {
  it('rounds lead up to the next whole lb/ft² (1 lb = 1/64"), 2 lb minimum', () => {
    expect(recommend(0.5, 'lead')).toMatchObject({ mm: 2 * 25.4 / 64 });
    expect(recommend(0.5, 'lead').label).toMatch(/^2 lb\/ft² lead \(1\/32", 0\.79 mm\)/);
    expect(recommend(0.8, 'lead').label).toMatch(/^3 lb\/ft² lead \(3\/64"/);
    expect(recommend(1.58, 'lead').label).toMatch(/^4 lb\/ft² lead \(1\/16", 1\.59 mm\)/);
    // the old list jumped from 4 lb (1.59 mm) to 6 lb (2.38 mm); now 1.64 mm gets 5 lb (1.98 mm)
    expect(recommend(1.64, 'lead').label).toMatch(/^5 lb\/ft² lead \(5\/64", 1\.98 mm\)/);
    expect(recommend(7, 'lead').label).toMatch(/^18 lb\/ft² lead \(9\/32", 7\.14 mm\)/);
    expect(recommend(0, 'lead').label).toMatch(/No additional/);
  });
  it('gypsum in 5/8" sheets credited at 14 mm each (NCRP 147 minimum)', () => {
    expect(recommend(14, 'gypsum')).toMatchObject({ mm: 14 });
    expect(recommend(15, 'gypsum').label).toMatch(/^2 layers .*28 mm credited, 14 mm per sheet/);
    expect(recommend(28.5, 'gypsum').label).toMatch(/^3 layers/);
  });
});
