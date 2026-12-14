import { describe, expect, it } from 'vitest';
import { computeBarrier, dbtPerPatient, thicknessForTransmission } from '../calc';
import { evaluateChecklist } from '../checklist';
import { DBT_MIX_PRESETS, defaultDataTables } from '../ncrp147';
import { availableTemplates, defaultSources, newBarrier, newProject } from '../project';
import type { Project } from '../types';

function mammoRoom(N: number): Project {
  const p = newProject();
  p.roomType = 'mammo';
  p.patientsPerWeek = N;
  p.sources = defaultSources('mammo');
  return p;
}

describe('DBT data (Yang et al.)', () => {
  it('Table 8 fits and Table 9 per-view values are the built-in defaults', () => {
    const d = defaultDataTables();
    expect(d.distributions.dbt.secondaryFit.gypsum).toEqual({ alpha: 0.0629, beta: 0.3191, gamma: 0.2934 });
    expect(d.distributions.dbt.secondaryFit.lead).toEqual({ alpha: 17.24, beta: 66.96, gamma: 0.2159 });
    expect(d.dbt.perView).toEqual({ cc2d: 6.07e-3, t2d: 4.83e-2, a2d: 6.49e-3, cc3d: 7.85e-3, t3d: 1.43e-2, a3d: 7.89e-3 });
    // typical 2D+3D screening exam = 1.05e-1 mGy/patient (paper's discussion)
    expect(dbtPerPatient(DBT_MIX_PRESETS[0].mix, d.dbt.perView)).toBeCloseTo(0.105, 3);
  });

  it('reproduces the Yang 2017 worked example: 100 patients/wk combo, office at 2 m -> 2.62 mGy/wk, B = 7.6e-3, ~23 mm gypsum', () => {
    const p = mammoRoom(100);
    const b = newBarrier('secondaryWall', 1, p.sources);
    expect(b.material).toBe('gypsum');
    b.contributions[0].distance = { mode: 'manual', valueM: 2, offsetM: 0 }; // the paper uses d = 2 m directly
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(true);
    expect(r.totalUnshielded!).toBeCloseTo(2.62, 2);
    expect(r.requiredB!).toBeCloseTo(7.6e-3, 4);
    expect(r.requiredMm!).toBeGreaterThan(22.5);
    expect(r.requiredMm!).toBeLessThan(23.0); // paper: "a minimum of 23 mm gypsum is needed"
    expect(r.requiredMm!).toBeCloseTo(thicknessForTransmission(0.02 / r.totalUnshielded!, p.data.distributions.dbt.secondaryFit.gypsum!), 6);
    expect(r.recommendation!.label).toMatch(/^2 layers of 5\/8" gypsum/);
  });

  it('floor and ceiling use the Yang 2016 per-patient values; exam mix changes walls only', () => {
    const p = mammoRoom(100);
    const floor = newBarrier('floor', 1, p.sources);
    const ceil = newBarrier('ceiling', 1, p.sources);
    const wall = newBarrier('secondaryWall', 1, p.sources);
    expect([floor.material, ceil.material, newBarrier('door', 1, p.sources).material]).toEqual(['concrete', 'concrete', 'wood']);
    for (const b of [floor, ceil, wall]) b.contributions[0].distance = { mode: 'manual', valueM: 3, offsetM: 0 };
    p.barriers = [floor, ceil, wall];
    expect(computeBarrier(floor, p).totalUnshielded).toBeCloseTo((0.164 * 100) / 9, 9);
    expect(computeBarrier(ceil, p).totalUnshielded).toBeCloseTo((0.0366 * 100) / 9, 9);
    const combo = computeBarrier(wall, p).totalUnshielded!;
    p.sources[0].dbtMix = { ...DBT_MIX_PRESETS[1].mix }; // 3D only
    const only3d = computeBarrier(wall, p).totalUnshielded!;
    expect(only3d).toBeCloseTo(((2 * 7.85e-3 + 1.43e-2 + 7.89e-3) * 100) / 9, 9);
    expect(only3d).toBeLessThan(combo);
    expect(computeBarrier(floor, p).totalUnshielded).toBeCloseTo((0.164 * 100) / 9, 9);
  });

  it('NCRP 147 2D mammography distribution still available', () => {
    const p = mammoRoom(100);
    p.sources[0].distribution = 'mammo';
    const b = newBarrier('secondaryWall', 1, p.sources);
    b.contributions = b.contributions.map((c) => ({ ...c, distribution: 'mammo' }));
    b.contributions[0].distance = { mode: 'manual', valueM: 2, offsetM: 0 };
    p.barriers = [b];
    expect(computeBarrier(b, p).totalUnshielded).toBeCloseTo((0.036 * 100) / 4, 9);
  });

  it('mammo room: secondary-only templates and breast-imaging checklist items', () => {
    const p = mammoRoom(100);
    expect(availableTemplates(p.sources).map((t) => t.id)).not.toContain('chestWall');
    const ids = evaluateChecklist(p).map((e) => e.item.id);
    expect(ids).toEqual(expect.arrayContaining(['breastVendor', 'dbtMix', 'breastDoor']));
  });
});
