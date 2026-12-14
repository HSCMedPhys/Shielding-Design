import { describe, expect, it } from 'vitest';
import { computeBarrier, sourceFitLabel } from '../calc';
import { cbctWeeklyAt1m, HPA_UNKNOWN_SCANNER } from '../cbct';
import { evaluateChecklist } from '../checklist';
import { availableTemplates, defaultSources, newBarrier, newCbctSource, newProject, uid } from '../project';
import type { MaterialId } from '../ncrp147';
import type { Barrier, BarrierLocation, Contribution, Project } from '../types';

// Dental / maxillofacial cone-beam CT: AAPM TG-261 (2023) Sec. 3 and HPA-RPD-065 (Holroyd & Walker 2010) Sec. 2.

function cbctProject(scansPerWeek: number, uGyPerScan: number = HPA_UNKNOWN_SCANNER.uGyPerScan) {
  const p = newProject();
  p.roomType = 'cbct';
  const s = newCbctSource(0);
  s.cbct = { protocols: [{ id: uid(), name: 'All scans', scansPerWeek, uGyPerScan }] };
  p.sources = [s];
  return { p, s };
}
const secondary = (sourceId: string, d: number): Contribution => ({
  id: uid(),
  label: 'CBCT scatter',
  kind: 'secondary',
  sourceId,
  distribution: 'rad_all',
  U: 1,
  preshield: 'none',
  scatter: 'side',
  distance: { mode: 'manual', valueM: d, offsetM: 0 },
});
function solve(p: Project, contributions: Contribution[], material: MaterialId = 'lead', loc: BarrierLocation = 'wall', T = 1) {
  const b: Barrier = { id: uid(), name: 'w', location: loc, adjacentArea: '', controlled: false, T, material, existing: [], contributions, geometry: null, notes: '' };
  p.barriers = [b];
  const r = computeBarrier(b, p);
  expect(r.errors.concat(r.contributions.flatMap((c) => c.errors))).toEqual([]);
  return r;
}

describe('CBCT workload', () => {
  it('weekly kerma at 1 m = Σ scans/week × µGy per scan', () => {
    const w = cbctWeeklyAt1m({
      protocols: [
        { id: 'a', name: 'Small FOV', scansPerWeek: 15, uGyPerScan: 8 },
        { id: 'b', name: 'Large FOV', scansPerWeek: 5, uGyPerScan: 30 },
        { id: 'c', name: 'Unused', scansPerWeek: 0, uGyPerScan: null },
      ],
    });
    expect(w.errors).toEqual([]);
    expect(w.kermaAt1m).toBeCloseTo(0.27, 10); // (120 + 150) µGy
    expect(w.scans).toBe(20);
  });
  it('asks for scans/week and the scatter value', () => {
    expect(cbctWeeklyAt1m({ protocols: [] }).errors.length).toBe(1);
    expect(cbctWeeklyAt1m({ protocols: [{ id: 'a', name: 'X', scansPerWeek: 10, uGyPerScan: null }] }).errors[0]).toMatch(/µGy per scan/);
  });
  it('defaults: room type sets up one CBCT unit with the HPA unknown-scanner value and 120 kVp CT secondary fits', () => {
    const [s] = defaultSources('cbct');
    expect(s.method).toBe('cbct');
    expect(s.cbct!.protocols[0].uGyPerScan).toBe(40);
    expect(s.cbct!.protocols[0].scansPerWeek).toBeNull();
    const p = newProject();
    expect(sourceFitLabel(s, p.data)).toMatch(/120 kVp CT scanner secondary/);
    // every barrier is secondary only: no primary-wall templates
    expect(availableTemplates([s]).map((t) => t.id)).not.toContain('chestWall');
    expect(newBarrier('floor', 1, [s]).contributions.every((c) => c.kind === 'secondary')).toBe(true);
  });
});

describe('HPA-RPD-065 Table 1 (40 µGy/scan at 1 m, 120 kV, 0.3 mSv/yr, 100% occupancy)', () => {
  // HPA averages over 2000 h/yr (52 weeks): TADR2000 = 0.15 µSv/h  <=>  0.3 mSv/yr = 0.3/52 mSv/week.
  // HPA lead uses BIR/IPEM (2000) high-energy coefficients at 120 kV; NCRP 147's 120 kVp CT secondary fit gives lead
  // within 0.1 mm and concrete 15-20 mm thicker (more conservative).
  const rows = [
    { scans: 20, d: 0.5, B: 18e-4, pb: 1.9, concrete: 135 },
    { scans: 20, d: 1, B: 72e-4, pb: 1.3, concrete: 100 },
    { scans: 50, d: 0.5, B: 7.2e-4, pb: 2.3, concrete: 160 },
    { scans: 50, d: 1, B: 29e-4, pb: 1.7, concrete: 125 },
  ];
  for (const row of rows)
    it(`${row.scans} scans/wk at ${row.d} m -> B ${row.B.toExponential(1)}, ${row.pb} mm Pb, ${row.concrete} mm concrete`, () => {
      const { p, s } = cbctProject(row.scans);
      p.data.designGoals.uncontrolled = 0.3 / 52;
      const lead = solve(p, [secondary(s.id, row.d)]);
      expect(Math.abs(lead.requiredB! - row.B) / row.B).toBeLessThan(0.03);
      expect(Math.abs(lead.requiredMm! - row.pb)).toBeLessThanOrEqual(0.1);
      const conc = solve(p, [secondary(s.id, row.d)], 'concrete');
      expect(conc.requiredMm! - row.concrete).toBeGreaterThanOrEqual(0);
      expect(conc.requiredMm! - row.concrete).toBeLessThan(20);
    });
});

describe('CBCT in the app', () => {
  it('NCRP 147 design goal: 20 scans/wk × 40 µGy at 2 m to an office -> 0.2 mGy/wk unshielded, B = 0.1', () => {
    const { p, s } = cbctProject(20);
    const r = solve(p, [secondary(s.id, 2)]);
    expect(r.totalUnshielded!).toBeCloseTo(0.2, 10);
    expect(r.requiredB!).toBeCloseTo(0.1, 10);
    expect(r.contributions[0].basis).toMatch(/TG-261/);
  });
  it('rejects a primary contribution and warns on floors/ceilings', () => {
    const { p, s } = cbctProject(20);
    const b: Barrier = {
      id: uid(), name: 'w', location: 'wall', adjacentArea: '', controlled: false, T: 1, material: 'lead', existing: [],
      contributions: [{ ...secondary(s.id, 2), kind: 'primary' }], geometry: null, notes: '',
    };
    p.barriers = [b];
    expect(computeBarrier(b, p).contributions[0].errors.join()).toMatch(/secondary radiation only/);
    const floor = solve(p, [secondary(s.id, 2)], 'concrete', 'floor');
    expect(floor.warnings.join()).toMatch(/out-of-plane/);
  });
  it('gypsum falls back to the 120 kVp primary-beam fit with a warning', () => {
    const { p, s } = cbctProject(20);
    const r = solve(p, [secondary(s.id, 2)], 'gypsum');
    expect(r.requiredMm!).toBeGreaterThan(0);
    expect(r.warnings.join()).toMatch(/primary-beam fit/);
  });
  it('checklist asks for CBCT workload and vendor data', () => {
    const { p } = cbctProject(0);
    const items = Object.fromEntries(evaluateChecklist(p).map((e) => [e.item.id, e]));
    expect(items.cbctWorkload.outcome).toBe('fail');
    expect(items.cbctVendorData).toBeDefined();
    p.sources[0].cbct!.protocols[0].scansPerWeek = 20;
    expect(Object.fromEntries(evaluateChecklist(p).map((e) => [e.item.id, e])).cbctWorkload.outcome).toBe('done');
  });
});
