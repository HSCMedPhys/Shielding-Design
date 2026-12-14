import { describe, expect, it } from 'vitest';
import { computeBarrier, sourceFit, sourceFitLabel, thicknessForTransmission, transmission } from '../calc';
import { asymptoticTvl, dexaFit, dexaClearDistanceM, dexaWeeklyAt1m, defaultDexaParams, DEXA_SCATTER_PRESETS, NCRP_DEXA_SCATTER } from '../dexa';
import { evaluateChecklist } from '../checklist';
import { defaultSources, newBarrier, newDexaSource, newProject, uid } from '../project';
import { KVP_PRIMARY } from '../kvpFits';
import { isTvlFit, type MaterialId } from '../ncrp147';
import type { Barrier, Contribution, Project } from '../types';

// Bone densitometry (DXA): NCRP 147 Sec. 2.2.9 and Sec. 5.7.

function dexaProject(perWeek: number, seconds = 15, rate = 0.04) {
  const p = newProject();
  p.roomType = 'dexa';
  const s = newDexaSource(0);
  s.dexa = {
    ...defaultDexaParams('fan'),
    scatterMGyPerH: rate,
    exams: [
      { id: 'spine', name: 'AP spine', perWeek, scanSeconds: seconds },
      { id: 'hip', name: 'Hip', perWeek, scanSeconds: seconds },
    ],
  };
  p.sources = [s];
  return { p, s };
}
const secondary = (sourceId: string, d: number): Contribution => ({
  id: uid(),
  label: 'DXA scatter',
  kind: 'secondary',
  sourceId,
  distribution: 'rad_all',
  U: 1,
  preshield: 'none',
  scatter: 'side',
  distance: { mode: 'manual', valueM: d, offsetM: 0 },
});
function solve(p: Project, d: number, material: MaterialId = 'lead', T = 1, controlled = false) {
  const b: Barrier = { id: uid(), name: 'w', location: 'wall', adjacentArea: '', controlled, T, material, existing: [], contributions: [secondary(p.sources[0].id, d)], geometry: null, notes: '' };
  p.barriers = [b];
  const r = computeBarrier(b, p);
  expect(r.errors.concat(r.contributions.flatMap((c) => c.errors))).toEqual([]);
  return r;
}

describe('DXA workload (NCRP 147 Sec. 5.7)', () => {
  it('reproduces the Sec. 5.7 example: fan beam 0.04 mGy/h, spine + hip 15 s each, 60 patients/week → 0.5 h, 0.02 mGy/week at 1 m', () => {
    const { s } = dexaProject(60);
    const w = dexaWeeklyAt1m(s.dexa);
    expect(w.errors).toEqual([]);
    expect(w.hours).toBeCloseTo(0.5, 12);
    expect(w.kermaAt1m).toBeCloseTo(0.02, 12);
    expect(w.exams).toBe(120);
  });

  it('…so no structural shielding is needed even at 1 m with full occupancy (P = 0.02 mGy/week)', () => {
    const { p } = dexaProject(60);
    const r = solve(p, 1);
    expect(r.totalUnshielded).toBeCloseTo(0.02, 12);
    expect(r.requiredMm).toBe(0);
    expect(r.recommendation?.label).toBe('No additional shielding required');
  });

  it('NCRP 147 scatter rates: fan beam up to 0.04 mGy/h, pencil beam about 2 × 10⁻³ mGy/h at 1 m', () => {
    expect(NCRP_DEXA_SCATTER).toEqual({ fan: 0.04, pencil: 0.002 });
    // Hologic Horizon A/W/C: < 0.01 mGy/h at 2 m from the beam centre → 0.04 mGy/h at 1 m by inverse square
    expect(DEXA_SCATTER_PRESETS.find((x) => x.id === 'hologicHorizon')!.mGyPerH).toBeCloseTo(0.01 * 2 ** 2, 12);
  });

  it('Sec. 2.2.9: 2,500 patients a year (50/week) stays below 1 mGy per year at 1 m for a fan beam', () => {
    const { s } = dexaProject(50);
    expect(dexaWeeklyAt1m(s.dexa).kermaAt1m * 50).toBeLessThan(1);
  });

  it('asks for the scatter rate, exams per week and scan times', () => {
    expect(dexaWeeklyAt1m({ ...defaultDexaParams(), scatterMGyPerH: null }).errors.some((e) => /mGy\/h/.test(e))).toBe(true);
    expect(dexaWeeklyAt1m(defaultDexaParams()).errors.some((e) => /exams per week/.test(e))).toBe(true);
    const q = { ...defaultDexaParams(), exams: [{ id: 'a', name: 'Spine', perWeek: 10, scanSeconds: null }] };
    expect(dexaWeeklyAt1m(q).errors[0]).toMatch(/scan time/);
  });

  it('room type sets up one fan-beam DXA unit at 140 kVp with the Sec. 5.7 example scan times and no assumed workload', () => {
    const [s] = defaultSources('dexa');
    expect(s.method).toBe('dexa');
    expect(s.dexa!.beam).toBe('fan');
    expect(s.dexa!.scatterMGyPerH).toBe(0.04);
    expect(s.dexa!.kvp).toBe(140);
    expect(s.dexa!.exams.map((e) => [e.perWeek, e.scanSeconds])).toEqual([
      [null, 15],
      [null, 15],
    ]);
  });
});

describe('DXA transmission: asymptotic HVL at the highest kVp (Sec. 5.7 caveat 2)', () => {
  it('uses B = e^(−αx) from the Table A.1 primary-beam fit at 140 kVp', () => {
    const { p, s } = dexaProject(60);
    const a140 = KVP_PRIMARY.find((r) => r.kvp === 140)!.fits.lead!.alpha;
    const f = sourceFit(s, 'lead', p.data)!;
    expect(isTvlFit(f)).toBe(true);
    expect(transmission(1, f)).toBeCloseTo(Math.exp(-a140), 12);
    expect(sourceFitLabel(s, p.data)).toMatch(/asymptotic.*140 kVp/);
  });

  it('is conservative: transmits at least as much as the full 140 kVp primary-beam curve at every thickness', () => {
    for (const m of ['lead', 'concrete', 'gypsum', 'steel', 'glass', 'wood'] as MaterialId[]) {
      const full = KVP_PRIMARY.find((r) => r.kvp === 140)!.fits[m]!;
      const asym = dexaFit(KVP_PRIMARY, 140, m).fit!;
      for (const x of [0.1, 0.5, 1, 2, 5, 10, 50, 100]) expect(transmission(x, asym)).toBeGreaterThanOrEqual(transmission(x, full) * (1 - 1e-12));
    }
  });

  it('wood (β < 0 in Table A.1) keeps its full curve, which already lies above e^(−αx)', () => {
    const wood = KVP_PRIMARY.find((r) => r.kvp === 140)!.fits.wood!;
    expect(wood.beta).toBeLessThan(0);
    expect(dexaFit(KVP_PRIMARY, 140, 'wood').fit).toEqual(wood);
    expect(transmission(10, wood)).toBeGreaterThan(transmission(10, asymptoticTvl(wood)!));
  });

  it('a unit kVp between tabulated values uses the next higher row', () => {
    const { p, s } = dexaProject(60);
    s.dexa!.kvp = 138;
    expect(sourceFitLabel(s, p.data)).toMatch(/140 kVp/);
  });
});

describe('DXA barrier calculations', () => {
  it('a heavy workload close to the table needs some lead, solved with the asymptotic fit', () => {
    const { p, s } = dexaProject(200, 60); // 200 patients × 2 exams × 60 s = 6.67 h → 0.267 mGy/week at 1 m
    const r = solve(p, 1);
    const K = 0.04 * ((200 * 2 * 60) / 3600);
    expect(r.totalUnshielded).toBeCloseTo(K, 12);
    const f = sourceFit(s, 'lead', p.data)!;
    expect(r.requiredMm).toBeCloseTo(thicknessForTransmission(0.02 / K, f), 9);
    expect(r.recommendation!.mm).toBeGreaterThanOrEqual(r.requiredMm!); // rounded up to a standard lead weight
  });

  it('clear distance: unshielded scatter falls to P/T at √(K·T/P)', () => {
    expect(dexaClearDistanceM(0.08, 0.02)).toBeCloseTo(2, 12);
    expect(dexaClearDistanceM(0.08, 0.02, 0.25)).toBeCloseTo(1, 12);
    const { p } = dexaProject(120); // 0.04 mGy/week at 1 m
    expect(solve(p, Math.sqrt(2)).requiredMm).toBe(0);
    expect(solve(p, 1.3).requiredMm).toBeGreaterThan(0);
  });

  it('templates give secondary-only barriers for a DXA room', () => {
    const p = newProject();
    p.roomType = 'dexa';
    p.sources = defaultSources('dexa');
    for (const t of ['secondaryWall', 'floor', 'ceiling', 'door'] as const) expect(newBarrier(t, 1, p.sources).contributions.map((c) => c.kind)).toEqual(['secondary']);
  });
});

describe('DXA checklist', () => {
  const byId = (p: Project) => Object.fromEntries(evaluateChecklist(p).map((e) => [e.item.id, e]));
  it('workload item fails until filled in; the results item passes when no barrier needs shielding', () => {
    const p = newProject();
    p.roomType = 'dexa';
    p.sources = defaultSources('dexa');
    expect(byId(p).dexaWorkload.outcome).toBe('fail');
    expect(byId(p).dexaOperator).toBeDefined();
    const q = dexaProject(60).p;
    const b = newBarrier('secondaryWall', 1, q.sources);
    b.contributions[0].distance = { mode: 'manual', valueM: 1.5, offsetM: 0 };
    q.barriers = [b];
    const r = byId(q);
    expect(r.dexaWorkload.outcome).toBe('done');
    expect(r.dexaNone.outcome).toBe('done');
    expect(r.N).toBeUndefined(); // no NCRP patient workload
    b.contributions[0].distance = { mode: 'manual', valueM: 0.5, offsetM: 0 };
    q.sources[0].dexa!.exams[0].perWeek = 400;
    expect(byId(q).dexaNone.outcome).toBe('warn');
  });
});
