import { describe, expect, it } from 'vitest';
import { computeBarrier, thicknessForTransmission } from '../calc';
import { concreteScale } from '../ncrp147';
import { newBarrier, newProject, uid } from '../project';

function floorSecondary(existing: { mm: number; densityPcf?: number }[] = [], concreteDensityPcf?: number) {
  const p = newProject();
  p.patientsPerWeek = 125;
  const b = newBarrier('ceiling', 1); // secondary only, rad_all fwd/back
  b.material = 'concrete';
  b.concreteDensityPcf = concreteDensityPcf;
  b.contributions[0].distance = { mode: 'manual', valueM: 2.7, offsetM: 0 };
  b.existing = existing.map((e) => ({ id: uid(), material: 'concrete', note: '', ...e }));
  p.barriers = [b];
  return { p, b, r: computeBarrier(b, p) };
}

describe('concrete density (NCRP 147 Sec. 2.3.5)', () => {
  it('scale = density / 147 lb/ft³', () => {
    expect(concreteScale(null)).toBe(1);
    expect(concreteScale(115)).toBeCloseTo(0.7823, 4);
  });
  it('light-weight concrete needs about 1.28× the standard-weight thickness (Table 4.8: 1.3×)', () => {
    const std = floorSecondary().r.requiredMm!;
    const lw = floorSecondary([], 115).r.requiredMm!;
    expect(std).toBeGreaterThan(40); // NCRP 5.3.2 ceiling example ≈ 44 mm
    expect(lw / std).toBeCloseTo(147 / 115, 9);
  });
  it('an existing light-weight slab is credited as its standard-weight equivalent', () => {
    const { r: lw } = floorSecondary([{ mm: 100, densityPcf: 115 }]);
    const { r: eq } = floorSecondary([{ mm: 100 * (115 / 147) }]);
    expect(lw.contributions[0].existingMm).toBeCloseTo(eq.contributions[0].existingMm, 12);
    expect(lw.requiredMm).toBe(0);
  });
  it('thin light-weight slab: added standard concrete makes up the shortfall', () => {
    const { r, p } = floorSecondary([{ mm: 30, densityPcf: 115 }]);
    const fit = p.data.distributions.rad_all.secondaryFit.concrete!;
    const total = thicknessForTransmission(r.requiredB!, fit);
    expect(r.requiredMm!).toBeCloseTo(total - 30 * (115 / 147), 4);
  });

  it('existing layers add thickness, not multiply transmissions (which would under-call the barrier)', () => {
    const { r, p } = floorSecondary([{ mm: 20 }]);
    const fit = p.data.distributions.rad_all.secondaryFit.concrete!;
    expect(r.requiredMm!).toBeCloseTo(thicknessForTransmission(r.requiredB!, fit) - 20, 6);
  });
  it('existing concrete slab with lead solved: slab converted to its lead equivalent', () => {
    const p = newProject();
    p.patientsPerWeek = 125;
    const b = newBarrier('floor', 1);
    b.contributions = [b.contributions[0]]; // primary into the floor
    b.contributions[0].distance = { mode: 'manual', valueM: 4.1, offsetM: 0 };
    b.existing = [{ id: uid(), material: 'concrete', mm: 20, note: 'slab' }];
    p.barriers = [b];
    const r = computeBarrier(b, p);
    const D = p.data.distributions.rad_floor_other;
    const leadEq = thicknessForTransmission(
      // transmission of the slab alone, expressed as lead
      (() => { const f = D.primaryFit.concrete!; const g = f.gamma; return ((1 + f.beta / f.alpha) * Math.exp(f.alpha * g * 20) - f.beta / f.alpha) ** (-1 / g); })(),
      D.primaryFit.lead!,
    );
    expect(r.contributions[0].existingMm).toBeCloseTo(leadEq, 9);
    expect(r.requiredMm!).toBeGreaterThan(0);
  });
});
