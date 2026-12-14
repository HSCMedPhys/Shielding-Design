import { describe, expect, it } from 'vitest';
import { computeBarrier, validFit, sourceFitLabel, thicknessForTransmission, transmission } from '../calc';
import { evaluateChecklist } from '../checklist';
import { WENDT_SELF_SHIELDING, cnscDoseRate, defaultNmData, defaultNmParams, nmFit, nmWeeklyAt1m, OUMANO_TABLE_3, type NmNuclideId, type NmParams } from '../nm';
import { availableTemplates, defaultSources, newBarrier, newNmSource, newProject, PET_TEMPLATES, uid } from '../project';
import { normalize } from '../storage';
import type { MaterialId, TvlFit } from '../ncrp147';
import type { Barrier, Contribution, ExistingLayer, Project, Source } from '../types';

// General nuclear medicine. Worked examples reproduced:
//  • CNSC REGDOC-2.5.6 (2023) Appendix A: Tc-99m nuclear medicine department, Tables A4–A6 (dose rates through
//    1/16" lead with TVL1 1.1 mm / TVL2 1.0 mm, annual doses to the technologist, receptionist and physician).
//  • Oumano et al., J Appl Clin Med Phys 2025;26:e70084: Lu-177 DOTATATE treatment room wall (120.3 µGy/week, 1.48 mm lead).
// Data checks: Oumano Table 2 Archer fits reproduce their Table 3 HVL…MVL; RIB layers transcribed as printed.

const data = defaultNmData();

function nmProject(sources: Source[], N: number | null = 10): Project {
  const p = newProject();
  p.roomType = 'nm';
  p.patientsPerWeek = N;
  p.sources = sources;
  return p;
}
const src = (patch: Partial<NmParams> = {}, N?: number) => {
  const s = newNmSource('camera', 0);
  s.nm = { ...s.nm!, ...patch };
  if (N !== undefined) s.NOverride = N;
  return s;
};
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
function barrier(contributions: Contribution[], opts: { material?: MaterialId; T?: number; existing?: ExistingLayer[]; controlled?: boolean } = {}): Barrier {
  return {
    id: uid(),
    name: 'b',
    location: 'wall',
    adjacentArea: '',
    controlled: opts.controlled ?? false,
    T: opts.T ?? 1,
    material: opts.material ?? 'lead',
    existing: opts.existing ?? [],
    contributions,
    geometry: null,
    notes: '',
  };
}
function solve(p: Project, b: Barrier) {
  p.barriers = [b];
  const r = computeBarrier(b, p);
  expect(r.errors.concat(r.contributions.flatMap((c) => c.errors))).toEqual([]);
  return r;
}
const near = (actual: number, expected: number, rel = 0.005) => expect(Math.abs(actual / expected - 1)).toBeLessThan(rel);

describe('Two-TVL transmission (CNSC REGDOC-2.5.6 Eq. 1)', () => {
  const f: TvlFit = { tvl1: 1.1, tvl2: 1.0 };
  it('is 10^(−x/TVL1) up to TVL1 and a decade per TVL2 beyond', () => {
    expect(transmission(0, f)).toBe(1);
    near(transmission(0.55, f), Math.pow(10, -0.5), 1e-12);
    near(transmission(1.1, f), 0.1, 1e-12);
    near(transmission(1.6, f), 0.1 * Math.pow(10, -0.5), 1e-12);
    near(transmission(3.1, f), 0.001, 1e-12);
  });
  it('inverts exactly on both segments', () => {
    for (const x of [0.2, 1.1, 1.7, 4.8, 12]) near(thicknessForTransmission(transmission(x, f), f), x, 1e-9);
    const i123 = data.nuclides.I123.layers.lead!;
    // I-123: 1.4 mm for the first decade, then 12.3 mm per decade (529 keV)
    near(thicknessForTransmission(0.01, { tvl1: i123.tvl1, tvl2: i123.tvl2 }), 13.7, 1e-9);
  });
});

describe('Nuclide data', () => {
  it('RIB effective dose rates and layers as printed (µSv·m²/MBq·h = mSv/h per MBq × 1000)', () => {
    const n = data.nuclides;
    expect(n.Tc99m.gamma).toBe(0.01853);
    expect(n.Tc99m.layers.lead).toEqual({ hvl1: 0.4, hvl2: 0.3, tvl1: 1.1, tvl2: 1.0 });
    expect(n.Tc99m.layers.concrete).toEqual({ hvl1: 84.3, hvl2: 30.5, tvl1: 151.0, tvl2: 83.2 });
    expect(n.I131.gamma).toBe(0.05471);
    expect(n.I131.layers.lead).toEqual({ hvl1: 3.9, hvl2: 3.1, tvl1: 11.6, tvl2: 16.8 });
    expect(n.I131.layers.concrete).toEqual({ hvl1: 118, hvl2: 49.8, tvl1: 225.9, tvl2: 134.1 });
    expect(n.I123.gamma).toBe(0.02963);
    expect(n.Tl201.gamma).toBe(0.01459);
    expect(n.Ga67.gamma).toBe(0.02254);
    expect(n.In111.gamma).toBe(0.06325);
    expect(n.Lu177.gamma).toBe(0.004935);
    // REGDOC-2.5.6 Table A1 uses the same constants: Tc-99m 1.853E-2, I-131 5.471E-2 µSv h⁻¹ MBq⁻¹ m²
    for (const id of Object.keys(n) as NmNuclideId[]) {
      if (id === 'Sm153' || id === 'Xe133') continue; // not in the RIB: entered by the user
      for (const m of ['lead', 'steel', 'concrete'] as const) {
        const l = n[id].layers[m]!;
        expect(l.tvl1).toBeGreaterThan(l.hvl1);
      }
    }
  });
  it('Sm-153 and Xe-133 (not in the RIB): Smith & Stabin 2012 Γ (air kerma × 1.4) and lead layers; steel/concrete blocked', () => {
    // results/table1.csv: Sm-153 Γ_R 0.481, Pb 0.0876/0.204/0.432/1.67/17.6 mm; Xe-133 Γ_R 0.568, Pb 0.0379/0.0982/0.4/1.35/2.29 mm
    expect(data.nuclides.Sm153.gamma).toBeCloseTo(0.481 * 0.023688 * 1.4, 4);
    expect(data.nuclides.Xe133.gamma).toBeCloseTo(0.568 * 0.023688 * 1.4, 4);
    // the conversion reproduces Tc-99m: Γ_R 0.795 → 0.01883 µGy·m²/MBq·h air kerma (RIB effective 0.01853)
    expect(0.795 * ((8.764e-3 * 1e-4) / 37) * 1e6).toBeCloseTo(0.01883, 4);
    const sm = nmFit(data, 'Sm153', 'lead').fit!;
    const Bs = [0.5, 0.25, 0.1, 0.01, 0.001];
    [0.0876, 0.204, 0.432, 1.67, 17.6].forEach((x, i) => {
      expect(transmission(x, sm)).toBeCloseTo(Bs[i], 9);
      expect(thicknessForTransmission(Bs[i], sm)).toBeCloseTo(x, 9);
    });
    // log-linear between points, and the last slope continues: 1e-4 at 17.6 + (17.6 − 1.67)
    expect(thicknessForTransmission(1e-4, sm)).toBeCloseTo(17.6 + 15.93, 6);
    expect(transmission((1.67 + 17.6) / 2, sm)).toBeCloseTo(Math.pow(10, -2.5), 9);
    expect(validFit(nmFit(data, 'Xe133', 'lead').fit)).toBe(true);
    expect(validFit(sm)).toBe(true);
    // end to end: a Xe-133 lead barrier solves
    const s = src({ nuclide: 'Xe133', activityMBq: 555, delayH: 0, durationH: 0.25 }, 20);
    const r = solve(nmProject([s]), barrier([contrib(s.id, 1)]));
    expect(r.requiredMm!).toBeGreaterThan(0);
    for (const m of ['concrete', 'steel'] as MaterialId[]) {
      expect(nmFit(data, 'Sm153', m).fit).toBeNull();
      expect(nmFit(data, 'Xe133', m).fit).toBeNull();
    }
    expect(data.nuclides.Sm153.halfLifeH).toBeCloseTo(46.28, 2);
    expect(data.nuclides.Xe133.halfLifeH / 24).toBeCloseTo(5.2475, 4);
  });
  it('a nuclide without Γ is blocked', () => {
    const d = defaultNmData();
    d.nuclides.Xe133.gamma = NaN;
    expect(nmWeeklyAt1m({ ...defaultNmParams(), nuclide: 'Xe133' }, 10, d).errors.join()).toMatch(/Enter the dose-rate constant/);
  });
  it('a project saved before Sm-153 / Xe-133 / Zr-89 existed gets them on load, keeping its own edited values', () => {
    const old = JSON.parse(JSON.stringify(newProject()));
    delete old.data.nm.nuclides.Sm153;
    delete old.data.pet.nuclides.Zr89;
    delete old.data.pet.nuclides.Cu64.layers;
    old.data.nm.nuclides.Tc99m.gamma = 0.02;
    const p = normalize(old);
    expect(p.data.nm.nuclides.Sm153.name).toBe('Sm-153');
    expect(p.data.pet.nuclides.Zr89.name).toBe('Zr-89');
    expect(p.data.pet.nuclides.Cu64.layers?.lead?.tvl1).toBe(18.2);
    expect(p.data.nm.nuclides.Tc99m.gamma).toBe(0.02);
  });
  it('Wendt (AAPM 2020) self-shielding values are the cited opt-in credit; the default stays 1', () => {
    expect(WENDT_SELF_SHIELDING.Tc99m).toBe(0.622);
    expect(WENDT_SELF_SHIELDING.I131).toBe(0.64);
    expect(WENDT_SELF_SHIELDING.Lu177).toBe(0.661);
    expect(defaultNmParams().bodyTransmission).toBe(1);
  });
  it('Oumano et al. Table 2 Archer fits reproduce their Table 3 fractional-value layers within 0.5%', () => {
    const Bs = [0.5, 0.25, 0.1, 0.01, 0.001];
    for (const row of OUMANO_TABLE_3) {
      const fit = data.nuclides[row.nuclide].mc![row.material]!;
      row.layers.forEach((x, i) => near(thicknessForTransmission(Bs[i], fit), x, 0.005));
    }
  });
  it('basis selection: RIB by default, Monte Carlo where available, falling back with a note', () => {
    expect(nmFit(data, 'Tc99m', 'lead').basis).toBe('cnsc');
    const mc = { ...data, basis: 'mc' as const };
    expect(nmFit(mc, 'Tc99m', 'lead').fit).toEqual({ alpha: 2.558, beta: 1.01, gamma: 4.344 });
    const i123 = nmFit(mc, 'I123', 'lead');
    expect(i123.basis).toBe('cnsc');
    expect(i123.note).toMatch(/No Monte Carlo fit/);
    expect(nmFit(data, 'Tc99m', 'gypsum').basis).toBe('mc'); // RIB has no gypsum; MC fit used with a note
    expect(nmFit(data, 'In111', 'gypsum').fit).toBeNull();
  });
});

describe('CNSC REGDOC-2.5.6 Appendix A: Tc-99m department', () => {
  const G = data.nuclides.Tc99m.gamma / 1000; // mSv·m²/MBq·h
  const tvl = data.nuclides.Tc99m.layers.lead!;
  const R = (A: number, d: number, t: number) => cnscDoseRate(G, A, d, t, tvl.tvl1, tvl.tvl2);

  it('Table A4: 1470 MBq at 5 m behind 1.6 mm lead → 3.44E-5 mSv/h', () => {
    // 3.4456E-5: the report truncates to 3.44E-5
    near(R(1470, 5, 1.6), 3.44e-5, 0.002);
    // the engine's TVL transmission gives the same
    near((G * 1470 * transmission(1.6, { tvl1: 1.1, tvl2: 1.0 })) / 25, 3.4456e-5, 1e-3);
  });

  it('Table A5 dose rates (mSv/h)', () => {
    const rows: [number, number, number, number][] = [
      // A (MBq), d (m), t (mm Pb), printed R
      [370, 0.75, 0, 1.2e-2],
      [1100, 0.75, 0, 3.6e-2],
      [800, 0.75, 0, 2.6e-2],
      [1470, 0.75, 0, 4.8e-2],
      [1470, 3, 0, 3.0e-3],
      [370, 3, 0, 7.6e-4],
      [800, 3, 0, 1.6e-3],
      [370, 13, 0, 4.1e-5],
      [1100, 13, 0, 1.2e-4],
      [800, 13, 0, 8.8e-5],
      [370, 10, 0, 6.9e-5],
      [1100, 10, 0, 2.0e-4],
      [800, 10, 0, 1.5e-4],
      [1470, 13, 0, 1.6e-4],
      [370, 5, 1.6, 8.7e-6],
      [1470, 5, 1.6, 3.4e-5],
      [800, 5, 1.6, 1.9e-5],
      [370, 9, 4.8, 1.7e-9],
      [1470, 9, 4.8, 6.7e-9],
      [800, 9, 4.8, 3.7e-9],
      [370, 7, 1.6, 4.4e-6],
      [1470, 7, 1.6, 1.8e-5],
      [800, 7, 1.6, 9.6e-6],
    ];
    for (const [A, d, t, printed] of rows) expect(+R(A, d, t).toPrecision(2)).toBe(printed);
  });

  // Table A6: D = N × T × R × S (Eq. 2), no decay correction ("for simplicity"). Here each row runs through the app's
  // engine: a nuclear medicine source with decay off, N procedures (per year), behind existing lead.
  function annual(N: number, T: number, S: number, A: number, d: number, t: number): number {
    const s = src({ nuclide: 'Tc99m', activityMBq: A, delayH: 0, durationH: S, decay: false }, N);
    const p = nmProject([s]);
    p.data.designGoals.uncontrolled = 1e9; // evaluate the dose behind the existing layer only
    const r = solve(p, barrier([contrib(s.id, d)], { T, existing: t ? [{ id: uid(), material: 'lead', mm: t, note: '' }] : [] }));
    expect(r.requiredMm).toBe(0);
    return r.contributions[0].shieldedKerma! * T;
  }

  it('Table A6 technologist: 3.0633 mSv/year', () => {
    const rows = [
      [1750, 0.008, 370, 0.75, 0.0569],
      [1750, 0.008, 1100, 0.75, 0.1691],
      [1250, 0.008, 800, 0.75, 0.0878],
      [1750, 0.033, 370, 0.75, 0.2346],
      [1750, 0.033, 1470, 0.75, 0.9322],
      [1250, 0.033, 800, 0.75, 0.3624],
      [1750, 0.25, 1470, 3, 0.4414], // stress testing
      [1750, 0.25, 370, 3, 0.1111],
      [1750, 0.25, 1470, 3, 0.4414],
      [1250, 0.33, 800, 3, 0.2265],
    ];
    let total = 0;
    for (const [N, S, A, d, printed] of rows) {
      const D = annual(N, 1 / 3, S, A, d, 0);
      expect(+D.toFixed(4)).toBe(printed);
      total += D;
    }
    expect(+total.toFixed(4)).toBe(3.0633);
  });

  it('Table A6 receptionist: 0.19132 mSv/year (behind 1.6 mm lead from camera 2)', () => {
    const rows = [
      [1750, 0.008, 370, 13, 0, 0.0006],
      [1750, 0.008, 1100, 13, 0, 0.0017],
      [1250, 0.008, 800, 13, 0, 0.0009],
      [1750, 0.033, 370, 10, 0, 0.004],
      [1750, 0.033, 1100, 10, 0, 0.0118],
      [1250, 0.033, 800, 10, 0, 0.0061],
      [1750, 0.33, 370, 13, 0, 0.0234],
      [1750, 0.33, 1470, 13, 0, 0.0931],
      [1250, 0.33, 800, 13, 0, 0.0362],
      [875, 0.25, 370, 5, 1.6, 0.0019],
      [875, 0.25, 1470, 5, 1.6, 0.0075],
      // printed N = 675 for the bone scans at camera 2 (half of 1250 would be 625); the printed 0.0042 uses 675
      [675, 0.33, 800, 5, 1.6, 0.0042],
    ];
    let total = 0;
    for (const [N, S, A, d, t, printed] of rows) {
      const D = annual(N, 1, S, A, d, t);
      expect(+D.toFixed(4)).toBe(printed);
      total += D;
    }
    // the report adds its rounded rows (0.19132); unrounded the total is 0.19128
    near(total, 0.19132, 5e-4);
  });

  it('Table A6 physician in the adjacent clinic: 0.0176 mSv/year', () => {
    const rows = [
      [1750, 0.25, 1470, 5, 0.0075],
      [875, 0.25, 370, 5, 0.0009],
      [875, 0.25, 1470, 5, 0.0038],
      [625, 0.33, 800, 5, 0.0019],
      [875, 0.25, 370, 7, 0.0005],
      [875, 0.25, 1470, 7, 0.0019],
      [625, 0.33, 800, 7, 0.001],
    ];
    let total = 0;
    for (const [N, S, A, d, printed] of rows) {
      const D = annual(N, 0.5, S, A, d, 1.6);
      expect(+D.toFixed(4)).toBe(printed);
      total += D;
    }
    expect(+total.toFixed(4)).toBe(0.0176);
  });

  it('the receptionist sample calculation prints R = 3.8E-5 (1.66E-2 mSv); Table A5 and the equation give 3.4E-5', () => {
    near(1750 * 1 * 3.8e-5 * 0.25, 1.66e-2, 0.002);
    expect(+R(1470, 5, 1.6).toPrecision(2)).toBe(3.4e-5);
  });

  it('decay during the stay (TG-108 R_t) lowers each row slightly: 1.4% for a 15 min Tc-99m stay', () => {
    const on = nmWeeklyAt1m({ ...defaultNmParams(), activityMBq: 1470, durationH: 0.25, decay: true }, 1, data);
    const off = nmWeeklyAt1m({ ...defaultNmParams(), activityMBq: 1470, durationH: 0.25, decay: false }, 1, data);
    near(on.doseAt1m / off.doseAt1m, (1 - Math.exp(-Math.LN2 * 0.25 / 6.01)) / (Math.LN2 * 0.25 / 6.01), 1e-12);
    near(1 - on.doseAt1m / off.doseAt1m, 0.0143, 0.01);
  });
});

describe('Oumano et al. 2025: Lu-177 DOTATATE room wall', () => {
  // 5 patients/week × 7.4 GBq (200 mCi) × 4 h = 4000 mCi·h/week; point source 1.98 m from an 11.4 cm wall, occupied point
  // 0.30 m beyond: 2.40 m. Exposure-rate constant 0.181 R·cm²/mCi·h × 9.57E-3 Gy/R (Smith & Stabin).
  const oumanoGamma = (0.181 * 9.57e-3 * 1e6) / 1e4 / 37; // µGy·m²/MBq·h
  function lu(basis: 'mc' | 'cnsc', gamma?: number) {
    const s = src({ nuclide: 'Lu177', activityMBq: 7400, delayH: 0, durationH: 4, decay: false }, 5);
    const p = nmProject([s]);
    p.data.nm.basis = basis;
    if (gamma) p.data.nm.nuclides.Lu177.gamma = gamma;
    return solve(p, barrier([contrib(s.id, 2.4)]));
  }
  it('D = 120.3 µGy/week, T = 0.166, 1.48 mm lead (Monte Carlo fit α 0.3855, β 1.071, γ 0.2822)', () => {
    const r = lu('mc', oumanoGamma);
    expect(+(r.totalUnshielded! * 1000).toFixed(1)).toBe(120.3);
    expect(+r.requiredB!.toFixed(3)).toBe(0.166);
    expect(+r.requiredMm!.toFixed(2)).toBe(1.48);
  });
  it('with the RIB constant and TVLs the same wall needs 2.0 mm lead (flagged: RIB TVL1 2.5 mm vs Monte Carlo TVL 1.99 mm)', () => {
    const r = lu('cnsc');
    near(r.totalUnshielded! * 1000, (0.004935 * 5 * 7400 * 4) / 5.76, 1e-9);
    near(r.requiredMm!, -2.5 * Math.log10(20 / ((0.004935 * 5 * 7400 * 4) / 5.76)), 1e-6);
    expect(+r.requiredMm!.toFixed(1)).toBe(2.0);
  });
});

describe('Engine and app integration', () => {
  it('decay before arrival and during the stay (TG-108 Eqs. 1–2)', () => {
    const q = { ...defaultNmParams('camera'), activityMBq: 925, delayH: 2, durationH: 0.5 };
    const w = nmWeeklyAt1m(q, 20, data);
    const T = 6.01;
    const fD = Math.exp((-Math.LN2 * 2) / T);
    const Rt = (1 - Math.exp((-Math.LN2 * 0.5) / T)) / ((Math.LN2 * 0.5) / T);
    near(w.doseAt1m, (0.01853 * 925 * fD * 0.5 * Rt * 20) / 1000, 1e-12);
    near(w.fDelay, fD, 1e-12);
  });
  it('excretion and self-attenuation credits multiply the dose', () => {
    const base = nmWeeklyAt1m(defaultNmParams(), 10, data).doseAt1m;
    const cred = nmWeeklyAt1m({ ...defaultNmParams(), voidFraction: 0.7, bodyTransmission: 0.6 }, 10, data).doseAt1m;
    near(cred / base, 0.42, 1e-12);
  });
  it('several locations sum at a barrier; worst-hour check uses patients at once and ignores T', () => {
    const inj = newNmSource('injection', 0);
    const wait = newNmSource('uptake', 1);
    const cam = newNmSource('camera', 2);
    const p = nmProject([inj, wait, cam], 40);
    const r = solve(p, barrier([contrib(inj.id, 3), contrib(wait.id, 2), contrib(cam.id, 4)], { T: 0.05 }));
    const sum = r.contributions.reduce((s, c) => s + c.unshieldedKerma!, 0);
    near(r.totalUnshielded!, sum, 1e-12);
    expect(r.hour).toBeTruthy();
    // waiting room: 2 patients for the first hour, from administration
    const wq = wait.nm!;
    const R1 = (1 - Math.exp(-Math.LN2 / 6.01)) / (Math.LN2 / 6.01);
    near(r.contributions[1].hourDose!, (2 * 0.01853 * 925 * R1) / 1000 / 4, 1e-9);
    expect(wq.simultaneous).toBe(2);
  });
  it('I-123 thyroid uptake: lead beyond the first TVL is governed by the 12.3 mm second TVL', () => {
    const s = src({ ...defaultNmParams('thyroid'), activityMBq: 370, delayH: 0, durationH: 1 }, 50);
    const p = nmProject([s]);
    const r = solve(p, barrier([contrib(s.id, 1)]));
    expect(r.requiredB!).toBeLessThan(0.1);
    expect(r.requiredMm!).toBeGreaterThan(1.4 + 12.3 * (-Math.log10(r.requiredB!) - 1) - 1e-6);
  });
  it('existing gypsum is not credited under the RIB basis but is with Monte Carlo fits for Tc-99m', () => {
    const s = src({}, 100);
    const gyp: ExistingLayer = { id: uid(), material: 'gypsum', mm: 31.8, note: '2 × 5/8"' };
    const p = nmProject([s]);
    const r1 = solve(p, barrier([contrib(s.id, 1.5)], { existing: [gyp], material: 'concrete' }));
    expect(r1.contributions[0].existingMm).toBeGreaterThan(0); // RIB has no gypsum → MC fit used with a note
    const s2 = src({ nuclide: 'In111', activityMBq: 222 }, 100);
    const p2 = nmProject([s2]);
    const b2 = barrier([contrib(s2.id, 1.5)], { existing: [gyp] });
    p2.barriers = [b2];
    const r2 = computeBarrier(b2, p2);
    expect(r2.contributions[0].existingMm).toBe(0);
    expect(r2.warnings.join(' ')).toMatch(/not credited/);
  });
  it('a barrier of wood (no data) gives a clear error', () => {
    const s = src({}, 10);
    const p = nmProject([s]);
    const b = barrier([contrib(s.id, 2)], { material: 'wood' });
    p.barriers = [b];
    const r = computeBarrier(b, p);
    expect(r.ok).toBe(false);
    expect(r.contributions[0].errors.join(' ')).toMatch(/No Tc-99m transmission data for wood/);
  });
  it('room type, templates, labels, storage and checklist', () => {
    const p = newProject();
    p.roomType = 'nm';
    p.sources = defaultSources('nm');
    expect(p.sources).toHaveLength(1);
    expect(p.sources[0].method).toBe('nm');
    expect(availableTemplates(p.sources)).toBe(PET_TEMPLATES);
    const b = newBarrier('secondaryWall', 0, p.sources);
    expect(b.contributions[0].label).toMatch(/^γ – /);
    expect(sourceFitLabel(p.sources[0], p.data)).toMatch(/Tc-99m: CNSC RIB/);
    const old = JSON.parse(JSON.stringify(p));
    delete old.data.nm;
    expect(normalize(old).data.nm.basis).toBe('cnsc');
    p.barriers = [b];
    const ids = evaluateChecklist(p, [computeBarrier(b, p)]).map((i) => i.item.id);
    for (const id of ['nmWorkload', 'nmLocations', 'nmCredits', 'nmHighEnergy', 'nmAboveBelow']) expect(ids).toContain(id);
  });
});
