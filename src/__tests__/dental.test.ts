import { describe, expect, it } from 'vitest';
import { computeBarrier, thicknessForTransmission } from '../calc';
import { defaultDentalParams, dentalAt1m, DENTAL_FITS_CP, DENTAL_FITS_1PH, kermaPerWorkload, type DentalParams } from '../dental';
import type { MaterialId } from '../ncrp147';
import { newProject, newSource, uid } from '../project';
import type { Barrier, Contribution } from '../types';

// NCRP Report No. 145, Appendix F worked examples.

function dentalProject(params: Partial<DentalParams>) {
  const p = newProject();
  p.roomType = 'dental';
  const s = { ...newSource('Intraoral', 'rad_all', 0), method: 'dental' as const, dental: { ...defaultDentalParams('intraoral'), ...params } };
  p.sources = [s];
  return { p, s };
}
const contrib = (sourceId: string, kind: 'primary' | 'secondary', d: number, U = 0): Contribution => ({
  id: uid(),
  label: kind,
  kind,
  sourceId,
  distribution: 'rad_all',
  U,
  preshield: 'none',
  scatter: 'side',
  distance: { mode: 'manual', valueM: d, offsetM: 0 },
});
function solve(p: ReturnType<typeof dentalProject>['p'], contributions: Contribution[], material: MaterialId = 'lead', T = 1) {
  const b: Barrier = { id: uid(), name: 'w', location: 'wall', adjacentArea: '', controlled: false, T, material, existing: [], contributions, geometry: null, notes: '' };
  p.barriers = [b];
  const r = computeBarrier(b, p);
  expect(r.errors.concat(r.contributions.flatMap((c) => c.errors))).toEqual([]);
  return r;
}

describe('NCRP 145 equations', () => {
  it('K_W(90 kVp, constant potential) = 3.775 mGy/mA·min (Eq. F.8, as in Sec. F.4.1)', () => {
    expect(kermaPerWorkload(90, 'cp')).toBeCloseTo(3.775, 2);
  });
  it('Table F.4a matches NCRP 147 Table A.1 at the same kVp', async () => {
    const { KVP_PRIMARY } = await import('../kvpFits');
    for (const row of DENTAL_FITS_CP) expect(row.fits).toEqual(KVP_PRIMARY.find((k) => k.kvp === row.kvp)!.fits);
    expect(DENTAL_FITS_1PH.map((r) => r.kvp)).toEqual([50, 70, 100]);
  });
});

describe('NCRP 145 Appendix F worked examples', () => {
  it('F.4.1 primary lateral wall: 90 kVp CP, 13 mA·min/wk, U 0.4, a_pt 0.1, 2 m, office -> B 4.07e-2, 0.39 mm Pb / 109 mm gypsum', () => {
    const { p, s } = dentalProject({ kvp: 90, waveform: 'cp', workload: 13, apt: 0.1 });
    const lead = solve(p, [contrib(s.id, 'primary', 2, 0.4)]);
    expect(lead.requiredB!).toBeCloseTo(4.07e-2, 4);
    expect(lead.requiredMm!).toBeCloseTo(0.39, 2);
    const gyp = solve(p, [contrib(s.id, 'primary', 2, 0.4)], 'gypsum');
    expect(Math.abs(gyp.requiredMm! - 109)).toBeLessThan(1);
  });
  it('F.4.1 with scatter and leakage: incident kerma up about 10% (NCRP: 0.41 mm Pb); exact Eq. F.15 depends on the leakage limit', () => {
    const run = (leakage: 'us' | 'iec') => {
      const { p, s } = dentalProject({ kvp: 90, waveform: 'cp', workload: 13, apt: 0.1, leakage });
      return solve(p, [contrib(s.id, 'primary', 2, 0.4), contrib(s.id, 'secondary', 2)]);
    };
    const iec = run('iec');
    expect(iec.contributions[1].U).toBe(0.4); // secondary uses (1 - U) of this barrier's primary
    const [pri, sec] = iec.contributions;
    expect(sec.unshieldedKerma! / pri.unshieldedKerma!).toBeLessThan(0.1);
    // IEC-rated head: close to NCRP's 0.41 mm; U.S.-rated head: leakage penetrates further -> thicker
    expect(iec.requiredMm!).toBeGreaterThan(0.39);
    expect(iec.requiredMm!).toBeLessThan(0.46);
    expect(run('us').requiredMm!).toBeGreaterThan(iec.requiredMm!);
  });
  it('F.4.2 open bay: 100 kVp, 12 mA·min/wk, U 0.4, a_pt 0.1, 2 m, 0.5 mA leakage -> 0.563 + 0.012 + 0.053 mGy/wk', () => {
    const k = dentalAt1m({ ...defaultDentalParams('intraoral'), kvp: 100, workload: 12, apt: 0.1, leakageMa: 0.5 }, 0.4);
    expect(k.primary / 4).toBeCloseTo(0.563, 3);
    expect(k.scatter / 4).toBeCloseTo(0.012, 3);
    expect(k.leakage / 4).toBeCloseTo(0.053, 3);
  });
  it('F.4.2 partition: NCRP answers (0.08 mm Pb, 2.6 cm gypsum, 1.1 cm glass) correspond to the patient present 1/10 of the time', () => {
    const { p, s } = dentalProject({ kvp: 100, waveform: 'cp', workload: 12, apt: 0.1, leakageMa: 0.5 });
    const cs = [contrib(s.id, 'primary', 2, 0.4), contrib(s.id, 'secondary', 2)];
    const lead = solve(p, cs, 'lead', 1 / 10).requiredMm!;
    expect(lead).toBeGreaterThan(0.08);
    expect(lead).toBeLessThan(0.12);
    const gyp = solve(p, cs, 'gypsum', 1 / 10).requiredMm!;
    expect(gyp).toBeGreaterThan(24);
    expect(gyp).toBeLessThan(34);
    const glass = solve(p, cs, 'glass', 1 / 10).requiredMm!;
    expect(glass).toBeGreaterThan(10);
    expect(glass).toBeLessThan(14);
  });
  it('Example I (Table F.10): floor, secondary only, 70 kVp CP, IEC leakage, W(1-U)T = 16 at 2 m -> 1.16 cm concrete', () => {
    const { p, s } = dentalProject({ kvp: 70, waveform: 'cp', workload: 32, leakage: 'iec' });
    const r = solve(p, [contrib(s.id, 'secondary', 2)], 'concrete', 1 / 2);
    expect(Math.abs(r.requiredMm! - 11.6)).toBeLessThan(1);
  });
  it('Example II (Table F.6): corridor wall, 70 kVp CP, a_pt·W·U·T = 0.125 at 1 m -> 5.19 cm gypsum primary', () => {
    const { p, s } = dentalProject({ kvp: 70, waveform: 'cp', workload: 15.625, apt: 0.1 });
    const r = solve(p, [contrib(s.id, 'primary', 1, 0.4)], 'gypsum', 1 / 5);
    expect(Math.abs(r.requiredMm! - 51.9)).toBeLessThan(1.5);
  });
  it('Example III (Tables F.5, F.9): waiting room, 70 kVp single phase, IEC, 32 mA·min/wk, U 0.4, a_pt 0.07, 1 m', () => {
    const { p, s } = dentalProject({ kvp: 70, waveform: '1ph', workload: 32, apt: 0.07, leakage: 'iec' });
    // table lookup used a_pt·W·U·T = 1 (calculated 0.9): 0.34 mm Pb / 10.73 cm gypsum
    const { p: p1, s: s1 } = dentalProject({ kvp: 70, waveform: '1ph', workload: 1 / (0.07 * 0.4), apt: 0.07, leakage: 'iec' });
    expect(Math.abs(solve(p1, [contrib(s1.id, 'primary', 1, 0.4)]).requiredMm! - 0.34)).toBeLessThan(0.01);
    expect(Math.abs(solve(p1, [contrib(s1.id, 'primary', 1, 0.4)], 'gypsum').requiredMm! - 107.3)).toBeLessThan(3);
    // secondary, W(1-U)T = 19.2: NCRP interpolates 0.44 (16) .. 0.60 (32) -> about 0.47 mm Pb
    void p;
    void s;
    const { p: p2, s: s2 } = dentalProject({ kvp: 70, waveform: '1ph', workload: 16, leakage: 'iec' });
    expect(solve(p2, [contrib(s2.id, 'secondary', 1)]).requiredMm!).toBeCloseTo(0.44, 1);
    const { p: p3, s: s3 } = dentalProject({ kvp: 70, waveform: '1ph', workload: 32, leakage: 'iec' });
    expect(solve(p3, [contrib(s3.id, 'secondary', 1)]).requiredMm!).toBeCloseTo(0.6, 1);
  });
  it('primary and secondary transmission: leakage attenuates exponentially (more penetrating than the Archer curve)', () => {
    const { p, s } = dentalProject({ kvp: 70, waveform: 'cp', workload: 20 });
    const r = solve(p, [contrib(s.id, 'secondary', 1.5)]);
    const c = r.contributions[0];
    expect(c.leakageKerma!).toBeGreaterThan(0);
    const fit = DENTAL_FITS_CP.find((k) => k.kvp === 70)!.fits.lead!;
    // thickness for scatter alone would be less than the solved one (leakage dominates at depth)
    const scatterOnly = thicknessForTransmission((r.P / r.T) / (c.unshieldedKerma! - c.leakageKerma!), fit);
    expect(r.requiredMm!).toBeGreaterThan(scatterOnly);
  });
});
