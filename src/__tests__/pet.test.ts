import { describe, expect, it } from 'vitest';
import { computeBarrier, sourceFitLabel, thicknessForTransmission, transmission } from '../calc';
import { evaluateChecklist } from '../checklist';
import {
  decayFactor,
  defaultPetData,
  TG108_F18,
  petFit,
  type PetNuclideId,
  type PetData,
  defaultPetParams,
  petDoseConstant,
  petWeeklyAt1m,
  reductionFactor,
  TG108_TABLE_IV,
  type PetParams,
} from '../pet';
import { availableTemplates, defaultSources, newBarrier, newCtSource, newPetSource, newProject, PET_TEMPLATES, uid } from '../project';
import { normalize } from '../storage';
import type { MaterialId } from '../ncrp147';
import type { Barrier, BarrierLocation, Contribution, ExistingLayer, Project, Source } from '../types';

// AAPM Task Group 108: PET and PET/CT Shielding Requirements (Madsen et al., Med Phys 2006;33:4–15).
// Every worked example in the report is reproduced here. Where the report's own arithmetic or rounding departs from
// its equations, the test asserts the value the equations give and the comment says what the report printed.

// The app's default F-18 constant is Wendt's 0.148 (see 'App defaults' below); the report's examples use TG-108's own.
function tg108(d: PetData): PetData {
  d.nuclides.F18.gamma = TG108_F18.gamma;
  d.patientConstantF18 = TG108_F18.patientConstantF18;
  return d;
}
const data = tg108(defaultPetData());
const F18_T12_H = 109.8 / 60;

function petProject(sources: Source[], N = 40): Project {
  const p = newProject();
  tg108(p.data.pet);
  p.roomType = 'pet';
  p.patientsPerWeek = N;
  p.sources = sources;
  return p;
}
const uptake = (patch: Partial<PetParams> = {}) => {
  const s = newPetSource('uptake', 0);
  s.pet = { ...s.pet!, ...patch };
  return s;
};
const scanner = (patch: Partial<PetParams> = {}) => {
  const s = newPetSource('scanner', 1);
  s.pet = { ...s.pet!, ...patch };
  return s;
};
const contrib = (sourceId: string, d: number, offsetM = 0): Contribution => ({
  id: uid(),
  label: '511 keV',
  kind: 'secondary',
  sourceId,
  distribution: 'rad_all',
  U: 1,
  preshield: 'none',
  scatter: 'side',
  distance: { mode: 'manual', valueM: d, offsetM },
});
function solve(
  p: Project,
  contributions: Contribution[],
  opts: { material?: MaterialId; loc?: BarrierLocation; T?: number; controlled?: boolean; existing?: ExistingLayer[] } = {},
) {
  const b: Barrier = {
    id: uid(),
    name: 'b',
    location: opts.loc ?? 'wall',
    adjacentArea: '',
    controlled: opts.controlled ?? false,
    T: opts.T ?? 1,
    material: opts.material ?? 'lead',
    existing: opts.existing ?? [],
    contributions,
    geometry: null,
    notes: '',
  };
  p.barriers = [b];
  const r = computeBarrier(b, p);
  expect(r.errors.concat(r.contributions.flatMap((c) => c.errors))).toEqual([]);
  return r;
}
const slab = (mm: number): ExistingLayer => ({ id: uid(), material: 'concrete', mm, note: 'floor slab' });
const uSv = (mSv: number) => mSv * 1000;
/** relative agreement; the report rounds R_t and F_U to two digits (0.91, 0.83, 0.68), which moves its results by up to ~1% */
const near = (actual: number, expected: number, rel = 0.01) => expect(Math.abs(actual / expected - 1)).toBeLessThan(rel);

describe('TG-108 data (Tables I, II, V and the dose-rate section)', () => {
  it('F-18 half-life 109.8 min, Γ 0.143 µSv·m²/MBq·h; 37 MBq gives 5.3 µSv/h at 1 m', () => {
    expect(data.nuclides.F18.halfLifeMin).toBe(109.8);
    expect(data.nuclides.F18.gamma).toBe(0.143);
    expect(0.143 * 37).toBeCloseTo(5.3, 1);
  });
  it('patient dose-rate constant 0.092 = 3.4 µSv·m²/h per 37 MBq, i.e. body absorption ≈ 0.36', () => {
    expect(petDoseConstant(defaultPetParams('uptake'), data)).toBe(0.092);
    expect(0.092 * 37).toBeCloseTo(3.4, 1);
    expect(1 - 0.092 / 0.143).toBeCloseTo(0.36, 2);
    // other nuclides: Γ × (1 − 0.36); unattenuated sources use Γ
    expect(petDoseConstant({ ...defaultPetParams(), nuclide: 'Ga68' }, data)).toBeCloseTo(0.134 * 0.64, 10);
    expect(petDoseConstant({ ...defaultPetParams(), patient: false }, data)).toBe(0.143);
  });
  it('Eq. 1: R_t = 0.91, 0.83, 0.76 for 30, 60, 90 min of F-18', () => {
    expect(reductionFactor(0.5, F18_T12_H)).toBeCloseTo(0.91, 2);
    expect(reductionFactor(1, F18_T12_H)).toBeCloseTo(0.83, 2);
    expect(reductionFactor(1.5, F18_T12_H)).toBeCloseTo(0.76, 2);
  });
  it('F_U for a 1 h uptake = exp(−0.693 × 60/110) = 0.68', () => {
    expect(decayFactor(1, F18_T12_H)).toBeCloseTo(0.68, 2);
  });
  it('positioning: about 30 µSv/h at 1 m for 555 MBq after 1 h uptake and voiding', () => {
    expect(0.092 * 555 * decayFactor(1, F18_T12_H) * 0.85).toBeCloseTo(30, -1);
  });
  it('Table V Archer fits reproduce the Table IV Monte Carlo transmission', () => {
    for (const r of TG108_TABLE_IV) {
      // lead within 0.5% to 30 mm (4.4% high at 50 mm, B = 0.0005); concrete within 1% throughout
      const leadTol = r.t <= 30 ? 0.005 : 0.05;
      expect(Math.abs(transmission(r.t, data.fits.lead!) / r.lead - 1)).toBeLessThan(leadTol);
      expect(Math.abs(transmission(r.t * 10, data.fits.concrete!) / r.concrete - 1)).toBeLessThan(0.01);
      // iron within 0.5% to 12 cm; beyond, B ≤ 0.001 and the fit drifts (+3%, −9%, +17% at 14, 16, 18 cm)
      if (r.iron !== null) expect(Math.abs(transmission(r.t * 10, data.fits.steel!) / r.iron - 1)).toBeLessThan(r.t <= 12 ? 0.005 : 0.2);
    }
  });
  it('design considerations: 10 cm concrete reduces dose 2.5×; 2.5 and 5.0 cm lead shields 40× and 1900×', () => {
    expect(1 / transmission(100, data.fits.concrete!)).toBeCloseTo(2.5, 1);
    expect(1 / transmission(25, data.fits.lead!)).toBeCloseTo(40, -1);
    expect(1 / transmission(50, data.fits.lead!) / 1900).toBeCloseTo(1, 1);
  });
  it('PET/CT section: 1.6 mm lead transmits 0.83 of 511 keV (report: 0.81)', () => {
    // Table IV interpolates to 0.828 at 1.6 mm too; the report's 0.81 is slightly low (i.e. it credits CT lead a little more)
    expect(transmission(1.6, data.fits.lead!)).toBeCloseTo(0.828, 3);
  });
});

describe('Uptake room (Eqs. 2–8)', () => {
  it('Eqs. 4–8 constants: 10.9 = 1/0.092; 218 (P = 20 µSv) and 1090 (P = 100 µSv); 5.89 / 29.5 in mCi', () => {
    expect(1 / 0.092).toBeCloseTo(10.9, 1);
    expect(10.9 * 20).toBeCloseTo(218, 10);
    expect(10.9 * 100).toBeCloseTo(1090, 10);
    expect(218 / 37).toBeCloseTo(5.89, 2);
    expect(1090 / 37).toBeCloseTo(29.5, 1);
  });
  it('Example 1: uncontrolled, T = 1, 4 m, 40 pt/wk × 555 MBq, 1 h uptake → B = 0.189; 1.2 cm lead or 15 cm concrete', () => {
    const s = uptake();
    const p = petProject([s]);
    const r = solve(p, [contrib(s.id, 4)]);
    near(r.requiredB!, 0.189); // 0.1882 with R_tU = 0.832 unrounded
    expect(r.requiredMm! / 10).toBeCloseTo(1.2, 1);
    const c = solve(p, [contrib(s.id, 4)], { material: 'concrete' });
    expect(c.requiredMm! / 10).toBeCloseTo(15, 0);
  });
});

describe('Imaging room (Eqs. 9–12)', () => {
  it('Example 2: 3 m from the scanner, 1 h uptake, 30 min imaging, voided → 59.7 µSv/wk; B = 0.34; 0.8 cm lead or 11 cm concrete', () => {
    const s = scanner();
    const p = petProject([s]);
    const r = solve(p, [contrib(s.id, 3)]);
    near(uSv(r.totalUnshielded!), 59.7); // 60.2 with F_U = 0.685 and R_tI = 0.909 unrounded
    near(r.requiredB!, 20 / 59.7); // the report prints 20/59.7 = 0.335 as 0.34
    expect(r.requiredMm! / 10).toBeCloseTo(0.8, 1);
    expect(solve(p, [contrib(s.id, 3)], { material: 'concrete' }).requiredMm! / 10).toBeCloseTo(11, 0);
  });
  it('Eqs. 11/12 constants: 256 = 218/0.85, 1280 = 1090/0.85 (rounded)', () => {
    expect(20 / 0.092 / 0.85).toBeCloseTo(256, 0);
    expect(100 / 0.092 / 0.85).toBeCloseTo(1280, -1);
  });
  it('scanner shielding credit (TG-108: realistically ~15%) scales the dose; default is none', () => {
    const s0 = scanner();
    const s1 = scanner({ gantryCredit: 0.15 });
    expect(s0.pet!.gantryCredit).toBe(0);
    const w0 = petWeeklyAt1m(s0.pet, 40, data).doseAt1m;
    expect(petWeeklyAt1m(s1.pet, 40, data).doseAt1m / w0).toBeCloseTo(0.85, 10);
  });
});

describe('Example 3 / Table VII: dedicated PET facility (Fig. 4)', () => {
  // [room, uptake d (m), tomograph d (m), P (µSv), T, uptake dose, tomograph dose, total, B ("none" when > 1)]
  const rows: [string, number, number, number, number, number, number, number, number | null][] = [
    ['Office 1', 8, 3, 20, 1, 27.1, 70.1, 97.2, 0.206],
    ['Office 2', 6, 3, 20, 1, 48.7, 70.1, 118.8, 0.169],
    ['Office 3', 8, 7, 20, 1, 27.1, 12.9, 40, 0.5],
    ['Office 4', 8.5, 9, 20, 1, 24, 7.8, 31.8, 0.629],
    ['Office 5', 8.5, 11, 20, 1, 24, 5.2, 29.2, 0.685],
    ['Office 6', 9.5, 13, 20, 1, 19.2, 3.7, 22.9, 0.872],
    ['Office 7', 12, 15, 20, 1, 12, 2.8, 14.8, null],
    ['Office 8', 7, 8, 20, 1, 35.4, 9.9, 45.3, 0.442],
    ['Office 9', 9, 9, 20, 1, 21.4, 7.8, 29.2, 0.685],
    ['Corridor 1', 2.5, 2.5, 100, 0.25, 277.8, 101, 378.8, null],
    ['Corridor 2', 9, 4, 20, 0.25, 21.6, 39.6, 60.2, null],
    ['PET control room', 9, 2.5, 100, 1, 21.4, 101, 122.4, 0.817],
    ['Gamma camera', 3, 10, 100, 1, 192.7, 6.3, 199, 0.503],
  ];

  // Table VII's tomograph column omits the 0.85 voiding factor of Eq. 9 (70.1 µSv at 3 m vs Example 2's 59.7 µSv for the
  // same inputs; 70.1 × 0.85 = 59.6), and its uptake column uses ≈0.85 where Eq. 3 has R_tU = 0.83 (27.1 vs 26.6 µSv at 8 m).
  // Its uptake doses imply a factor of 0.846–0.858 in place of R_tU (Office 2 is the 0.858 outlier). So Table VII is
  // 2–3% high for the uptake room and 18% high for the scanner. These tests reproduce it with voiding off, which the app
  // allows per source: tomograph doses within 1.5% (the report's rounded factors), uptake doses, totals and B within 3.5%.
  it.each(rows)('%s: weekly doses and transmission factor', (_room, du, dt, P, T, upDose, tomoDose, total, B) => {
    const su = uptake();
    const st = scanner({ voided: false });
    const p = petProject([su, st]);
    p.data.designGoals = { controlled: 0.1, uncontrolled: 0.02 };
    const r = solve(p, [contrib(su.id, du), contrib(st.id, dt)], { controlled: P === 100, T });
    const [cu, ct] = r.contributions;
    near(uSv(cu.unshieldedKerma!), upDose, 0.035);
    // within 1.5%, or 0.08 µSv where Table VII prints two significant figures (Office 6: 3.7 vs 3.77)
    expect(Math.abs(uSv(ct.unshieldedKerma!) - tomoDose)).toBeLessThan(Math.max(0.015 * tomoDose, 0.08));
    near(uSv(r.totalUnshielded!), total, 0.035);
    if (B === null) {
      expect(r.requiredB!).toBeGreaterThan(1);
      expect(r.requiredMm).toBe(0);
    } else near(r.requiredB!, B, 0.035);
  });

  it('with the voiding factor applied (Eq. 9, as in Example 2) the scanner dose is 0.85 × Table VII', () => {
    const st = scanner();
    const p = petProject([st]);
    const r = solve(p, [contrib(st.id, 3)]);
    near(uSv(r.totalUnshielded!), 70.1 * 0.85);
  });

  it('Table VIII: the gamma-camera (south) wall of the uptake room needs ≈ 5 mm lead', () => {
    // B = 0.503 → 5.3 mm (report: 5 mm). The other Table VIII entries do not follow from Table VII and Table V
    // (e.g. tomograph west wall 12.1 mm, where Office 2's B = 0.169 needs 12.5 mm), so they are not tested.
    expect(thicknessForTransmission(0.503, data.fits.lead!)).toBeCloseTo(5.3, 1);
    expect(thicknessForTransmission(0.169, data.fits.lead!)).toBeCloseTo(12.5, 1);
  });
});

describe('Rooms above and below (Fig. 5; Examples 4 and 5)', () => {
  // Floor-to-floor 4.3 m, patient 1 m above the floor, 10 cm concrete slab.
  it('Example 4 (room above): d = (4.3 − 1) + 0.5 = 3.8 m → 117 µSv/wk; B = 0.17; 1.25 cm lead (report: 1.3) or 15.9 cm concrete', () => {
    const s = uptake();
    const p = petProject([s]);
    const r = solve(p, [contrib(s.id, 4.3 - 1, 0.5)], { loc: 'ceiling' });
    expect(r.contributions[0].distanceM).toBeCloseTo(3.8, 10);
    near(uSv(r.totalUnshielded!), 117);
    expect(r.requiredB!).toBeCloseTo(0.17, 2);
    expect(r.requiredMm!).toBeCloseTo(12.5, 1);
    // The report prints 17 cm concrete here, which is Example 5's value (B = 0.15). B = 0.17 needs 15.9 cm (Table IV
    // interpolates to 15.9 cm too), so the report is ~1 cm conservative for this case.
    const c = solve(p, [contrib(s.id, 3.3, 0.5)], { loc: 'ceiling', material: 'concrete' });
    expect(c.requiredMm! / 10).toBeCloseTo(15.9, 1);
  });
  it('Example 4 with the 10 cm slab credited: 5.6 mm added lead (report: 0.65 cm) or 5.9 cm added concrete (report: 7 cm)', () => {
    // The report subtracts the slab's lead equivalent (0.65 cm) from 1.3 cm. Unrounded, those are 1.25 cm and 0.69 cm,
    // which leaves 0.56 cm. The app credits existing layers the same way (equivalent thickness), without the rounding.
    const s = uptake();
    const p = petProject([s]);
    expect(thicknessForTransmission(transmission(100, data.fits.concrete!), data.fits.lead!)).toBeCloseTo(6.9, 1);
    const r = solve(p, [contrib(s.id, 3.3, 0.5)], { loc: 'ceiling', existing: [slab(100)] });
    expect(r.requiredMm!).toBeCloseTo(5.6, 1);
    const c = solve(p, [contrib(s.id, 3.3, 0.5)], { loc: 'ceiling', material: 'concrete', existing: [slab(100)] });
    expect(c.requiredMm! / 10).toBeCloseTo(5.9, 1);
  });
  it('Example 5 (room below): d = (4.3 + 1) − 1.7 = 3.6 m → 131 µSv/wk; B = 0.15; 1.3 cm lead or 17 cm concrete', () => {
    const s = uptake();
    const p = petProject([s]);
    const r = solve(p, [contrib(s.id, 4.3 + 1, -1.7)], { loc: 'floor' });
    expect(r.contributions[0].distanceM).toBeCloseTo(3.6, 10);
    near(uSv(r.totalUnshielded!), 131);
    expect(r.requiredB!).toBeCloseTo(0.15, 2);
    expect(r.requiredMm! / 10).toBeCloseTo(1.3, 1);
    expect(solve(p, [contrib(s.id, 5.3, -1.7)], { loc: 'floor', material: 'concrete' }).requiredMm! / 10).toBeCloseTo(17, 0);
  });
  it('Example 5 with the 10 cm slab credited: 0.65 cm added lead or 7 cm added concrete', () => {
    const s = uptake();
    const p = petProject([s]);
    expect(solve(p, [contrib(s.id, 5.3, -1.7)], { loc: 'floor', existing: [slab(100)] }).requiredMm! / 10).toBeCloseTo(0.65, 1);
    expect(solve(p, [contrib(s.id, 5.3, -1.7)], { loc: 'floor', material: 'concrete', existing: [slab(100)] }).requiredMm! / 10).toBeCloseTo(7, 0);
  });
});

describe('Controlled areas (Example 6) and background (Example 7)', () => {
  it('Example 6: console ≥ 2.32 m from the scanner for < 5 mSv/yr (50 weeks)', () => {
    const w = petWeeklyAt1m(scanner().pet, 40, data);
    const D = Math.sqrt((w.doseAt1m * 50) / 5);
    near(D, 2.32, 0.005);
  });
  it('Example 7: 592 000 → 1000 cpm needs B = 0.0017, i.e. 4.2 cm lead (report: 3.9 cm “using Fig. 1”)', () => {
    // Both Table V and Table IV (log interpolation between 40 and 50 mm) give 4.2 cm. The report's 3.9 cm would
    // leave the background about 1.7× higher than the 1000 cpm target.
    const B = 1000 / 592000;
    expect(B).toBeCloseTo(0.0017, 4);
    expect(thicknessForTransmission(B, data.fits.lead!) / 10).toBeCloseTo(4.2, 1);
    expect(transmission(39, data.fits.lead!) / B).toBeGreaterThan(1.6);
  });
});

describe('App defaults: newer F-18 dose-rate constant (Wendt, AAPM 2020)', () => {
  it('Γ 0.148 µSv·m²/MBq·h and patient constant 0.148 × 0.64 = 0.0947', () => {
    const d = defaultPetData();
    expect(d.nuclides.F18.gamma).toBe(0.148);
    expect(d.patientConstantF18).toBeCloseTo(0.148 * (1 - d.bodyAbsorption), 4);
  });
  it('a project saved with TG-108’s F-18 constant (before v0.3.6) is warned; the current default is not', () => {
    const s = uptake();
    const old = petProject([s]); // petProject uses TG-108's constants
    const w = solve(old, [contrib(s.id, 4)]).contributions.flatMap((c) => c.warnings).join();
    expect(w).toMatch(/F-18 patient dose-rate constant is 0\.092.*default is 0\.0947/);
    const cur = petProject([s]);
    cur.data.pet = defaultPetData();
    expect(solve(cur, [contrib(s.id, 4)]).contributions.flatMap((c) => c.warnings).join()).not.toMatch(/patient dose-rate constant/);
  });
  it('raises the TG-108 Example 1 dose by 0.0947 / 0.092', () => {
    const w = petWeeklyAt1m(defaultPetParams('uptake'), 40, defaultPetData());
    const t = petWeeklyAt1m(defaultPetParams('uptake'), 40, tg108(defaultPetData()));
    expect(w.doseAt1m / t.doseAt1m).toBeCloseTo(0.0947 / 0.092, 6);
  });
});

describe('App behavior', () => {
  it('PET room type: uptake room + scanner sources, F-18 555 MBq, 1 h uptake, 30 min imaging', () => {
    const [u, s] = defaultSources('pet');
    expect(u.method).toBe('pet');
    expect(u.pet).toMatchObject({ nuclide: 'F18', activityMBq: 555, delayH: 0, durationH: 1, voided: false });
    expect(s.pet).toMatchObject({ delayH: 1, durationH: 0.5, voided: true, gantryCredit: 0 });
    expect(availableTemplates([u, s])).toBe(PET_TEMPLATES);
    expect(availableTemplates([u, s, newCtSource(2)])).toBe(PET_TEMPLATES);
    const b = newBarrier('floor', 1, [u, s]);
    expect(b.contributions.map((c) => c.sourceId)).toEqual([u.id, s.id]);
    expect(b.contributions.every((c) => c.kind === 'secondary')).toBe(true);
  });
  it('a barrier sums uptake and scanner doses (TG-108 Table VII)', () => {
    const su = uptake();
    const st = scanner();
    const p = petProject([su, st]);
    const both = solve(p, [contrib(su.id, 8), contrib(st.id, 3)]);
    const a = solve(p, [contrib(su.id, 8)]).totalUnshielded!;
    const b = solve(p, [contrib(st.id, 3)]).totalUnshielded!;
    expect(both.totalUnshielded!).toBeCloseTo(a + b, 12);
  });
  it('PET/CT: CT scatter is summed with the 511 keV dose, each with its own transmission fits', () => {
    const st = scanner();
    const ct = newCtSource(1);
    ct.ct = { headPerWeek: 0, bodyPerWeek: 40, dlpHead: null, dlpBody: null, contrast: false };
    const p = petProject([st, ct]);
    const pet = solve(p, [contrib(st.id, 3)]).requiredMm!;
    const ctOnly = solve(p, [{ ...contrib(ct.id, 3), label: 'CT' }]).requiredMm!;
    const both = solve(p, [contrib(st.id, 3), { ...contrib(ct.id, 3), label: 'CT' }]).requiredMm!;
    expect(both).toBeGreaterThan(Math.max(pet, ctOnly));
    // 511 keV governs: the CT adds little once the PET lead is in place (TG-108 "PET/CT installations")
    expect(both - pet).toBeLessThan(1);
  });
  it('steel uses the TG-108 iron fit; gypsum cannot be solved for, and existing gypsum is not credited', () => {
    const s = uptake();
    const p = petProject([s]);
    expect(solve(p, [contrib(s.id, 4)], { material: 'steel' }).requiredMm!).toBeGreaterThan(0);
    p.barriers = [{ ...p.barriers[0], material: 'gypsum' }];
    const bad = computeBarrier(p.barriers[0], p);
    expect(bad.ok).toBe(false);
    expect(bad.contributions[0].errors.join(' ')).toMatch(/lead, concrete and iron/);
    const withGyp = solve(p, [contrib(s.id, 4)], { existing: [{ id: 'g', material: 'gypsum', mm: 31.8, note: '' }] });
    const without = solve(p, [contrib(s.id, 4)]);
    expect(withGyp.requiredMm).toBeCloseTo(without.requiredMm!, 10);
    expect(withGyp.warnings.join(' ')).toMatch(/not credited/);
    expect(sourceFitLabel(s, p.data)).toMatch(/TG-108 Table V/);
  });
  it('nuclides with photons above 511 keV are not solved with the 511 keV data: blocked until their TVLs are entered', () => {
    for (const id of ['Ga68', 'Rb82', 'I124', 'Zr89'] as PetNuclideId[]) {
      const s = uptake({ nuclide: id });
      const p = petProject([s], 10);
      p.data.pet.nuclides[id].layers = {}; // as if cleared in Data tables
      const b: Barrier = { id: uid(), name: 'b', location: 'wall', adjacentArea: '', controlled: false, T: 1, material: 'lead', existing: [], contributions: [contrib(s.id, 3)], geometry: null, notes: '' };
      p.barriers = [b];
      const r = computeBarrier(b, p);
      expect(r.ok).toBe(false);
      expect(r.requiredMm).toBeNull();
      expect(r.contributions[0].errors.join()).toMatch(/underestimate.*Data tables/);
    }
  });
  it('entering a high-energy nuclide’s TVLs unblocks it and solves with REGDOC-2.5.6 Eq. 1', () => {
    const s = uptake({ nuclide: 'I124' });
    const p = petProject([s], 10);
    p.data.pet.nuclides.I124.layers = { lead: { hvl1: NaN, hvl2: NaN, tvl1: 30, tvl2: 45 } }; // concrete cleared
    const r = solve(p, [contrib(s.id, 3)]);
    const B = r.requiredB!;
    const expected = B >= 0.1 ? -30 * Math.log10(B) : 30 + 45 * (-Math.log10(B) - 1);
    expect(r.requiredMm!).toBeCloseTo(expected, 3);
    // concrete still blocked
    const b2 = { ...p.barriers[0], id: uid(), material: 'concrete' as MaterialId };
    expect(computeBarrier(b2, { ...p, barriers: [b2] }).ok).toBe(false);
  });
  it('Cu-64 uses its CNSC RIB layers (lead TVL 18.2 / 19.4 mm), never the 511 keV fit', () => {
    const f = petFit(defaultPetData(), 'Cu64', 'lead');
    expect(f.basis).toBe('layers');
    expect(f.fit).toEqual({ tvl1: 18.2, tvl2: 19.4 });
    expect(petFit(defaultPetData(), 'F18', 'lead').basis).toBe('tg108');
  });
  it('CNSC RIB (Jan. 2023 v7.1) layers as printed: Ga-68, Rb-82, I-124, Zr-89; Zr-89 Γ and half-life from the RIB', () => {
    const n = defaultPetData().nuclides;
    expect(n.Ga68.layers!.lead).toEqual({ hvl1: 7.2, hvl2: 4.8, tvl1: 18.3, tvl2: 18.6 });
    expect(n.Ga68.layers!.steel).toEqual({ hvl1: 36.3, hvl2: 16.7, tvl1: 72.9, tvl2: 46.7 });
    expect(n.Ga68.layers!.concrete).toEqual({ hvl1: 121.4, hvl2: 55.8, tvl1: 242.0, tvl2: 148.0 });
    expect(n.Rb82.layers!.lead).toEqual({ hvl1: 7.4, hvl2: 5.0, tvl1: 19.1, tvl2: 19.5 });
    expect(n.Rb82.layers!.steel).toEqual({ hvl1: 36.4, hvl2: 16.9, tvl1: 73.6, tvl2: 47.6 });
    expect(n.Rb82.layers!.concrete).toEqual({ hvl1: 121.4, hvl2: 56.6, tvl1: 243.5, tvl2: 150.0 });
    expect(n.I124.layers!.lead).toEqual({ hvl1: 9.7, hvl2: 9.7, tvl1: 35.1, tvl2: 47.5 });
    expect(n.I124.layers!.steel).toEqual({ hvl1: 35.8, hvl2: 21.4, tvl1: 83.6, tvl2: 68.5 });
    expect(n.I124.layers!.concrete).toEqual({ hvl1: 115.4, hvl2: 69.2, tvl1: 266.7, tvl2: 207.0 });
    expect(n.Zr89.layers!.lead).toEqual({ hvl1: 12.4, hvl2: 9.4, tvl1: 34.0, tvl2: 29.8 });
    expect(n.Zr89.layers!.steel).toEqual({ hvl1: 37.9, hvl2: 21.2, tvl1: 84.5, tvl2: 58.7 });
    expect(n.Zr89.layers!.concrete).toEqual({ hvl1: 120.0, hvl2: 68.0, tvl1: 267.1, tvl2: 179.4 });
    expect(n.Zr89.gamma).toBe(0.1543);
    expect(n.Zr89.halfLifeMin / (24 * 60)).toBeCloseTo(3.267, 6);
  });
  it('I-124 needs much more lead than F-18 behind a thick barrier (Wendt slide 14: 0.001 at ~12.5 cm vs ~4 cm)', () => {
    const d = defaultPetData();
    const x = (id: PetNuclideId) => thicknessForTransmission(0.001, petFit(d, id, 'lead').fit!);
    expect(x('I124')).toBeCloseTo(35.1 + 2 * 47.5, 6);
    expect(x('I124') / x('F18')).toBeGreaterThan(2.5);
    expect(x('Rb82')).toBeGreaterThan(x('F18'));
    expect(x('Ga68')).toBeGreaterThan(x('F18'));
  });
  it('a nuclide without Γ is blocked', () => {
    const d = defaultPetData();
    d.nuclides.Zr89.gamma = NaN;
    expect(petWeeklyAt1m({ ...defaultPetParams(), nuclide: 'Zr89' }, 10, d).errors.join()).toMatch(/Γ for Zr-89/);
  });
  it('Rb-82: 76 s half-life makes the integrated dose tiny (TG-108: at least 2× less than F-18 studies)', () => {
    const rb = petWeeklyAt1m(defaultPetParams('rb82'), 40, data).doseAt1m;
    const f = petWeeklyAt1m(defaultPetParams('scanner'), 40, data).doseAt1m;
    expect(rb).toBeLessThan(f / 2);
  });
  it('20 µSv in any one hour (Fla. Admin. Code 64E-5.312(1)(c)) is checked for uncontrolled areas, without occupancy', () => {
    // three uptake bays' worth of patients at once, 2 m from a corridor with T = 1/8: the weekly goal is met with less
    // lead than the hourly limit needs
    const s = uptake({ simultaneous: 3 });
    const p = petProject([s], 10);
    const r = solve(p, [contrib(s.id, 2)], { T: 1 / 8 });
    expect(r.hour).toBeTruthy();
    expect(r.hour!.shielded).toBeGreaterThan(0.02);
    expect(r.warnings.join(' ')).toMatch(/any one hour/);
    const c = solve(p, [contrib(s.id, 2)], { T: 1 / 8, controlled: true });
    expect(c.warnings.join(' ')).not.toMatch(/any one hour/);
  });
  it('asks for activity, time and patients per week', () => {
    expect(petWeeklyAt1m({ ...defaultPetParams(), activityMBq: null }, 40, data).errors.join(' ')).toMatch(/activity/);
    expect(petWeeklyAt1m({ ...defaultPetParams(), durationH: null }, 40, data).errors.join(' ')).toMatch(/time/);
    expect(petWeeklyAt1m(defaultPetParams(), null, data).errors.join(' ')).toMatch(/patients per week/);
  });
  it('older project files get the TG-108 data tables', () => {
    const old = JSON.parse(JSON.stringify(newProject()));
    delete old.data.pet;
    expect(normalize(old).data.pet).toEqual(defaultPetData());
  });
  it('checklist shows the PET items', () => {
    const p = petProject(defaultSources('pet'));
    const ids = evaluateChecklist(p, []).map((i) => i.item.id);
    for (const id of ['petWorkload', 'petLocations', 'petAboveBelow', 'petGantry', 'petCt', 'petCounting']) expect(ids).toContain(id);
    expect(ids).not.toContain('inRoomStaff');
  });
});
