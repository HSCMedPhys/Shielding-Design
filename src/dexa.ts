// Bone mineral densitometry (dual-energy x-ray absorptiometry, DXA / DEXA). NCRP 147 method:
//   Sec. 2.2.9 (p. 15): most modern bone mineral analyzers will not produce scattered radiation above 1 mGy per year
//     air kerma at 1 m for a busy facility (2,500 patients per year), which is the design goal for a fully occupied
//     uncontrolled area, so structural shielding is not required in most cases. Place the operator console as far away
//     as practicable.
//   Sec. 5.7 (pp. 101–102): the beam (pencil or narrow fan, from under the table) is intercepted by the detector, so only
//     scatter from the patient matters. A fan-beam scanner may give scattered air-kerma rates up to 0.04 mGy/h at 1 m;
//     pencil-beam scanners about 2 × 10⁻³ mGy/h. Weekly kerma at 1 m = scatter rate at 1 m × beam-on time per week,
//     from the manufacturer's scan times. Worked example: fan beam < 0.04 mGy/h, spine and hip 15 s each, 60 patients
//     per week (0.5 h/week) → < 0.02 mGy/week at 1 m: no structural shielding even for the smallest rooms.
//   Caveat 2: no attenuation data exist for these heavily filtered beams; a conservatively safe approach is to use the
//     asymptotic HVL at high attenuation for the highest kVp the unit uses. Here that is the NCRP 147 Table A.1
//     primary-beam fit at that kVp taken to its high-attenuation limit, B = e^(−αx), i.e. a single TVL = ln 10 / α.

import type { Fit, MaterialId, TvlFit, TxFit } from './ncrp147';

export interface DexaExam {
  id: string;
  name: string;
  /** exams of this type per week (each patient may have several, e.g. spine + hip) */
  perWeek: number | null;
  /** beam-on (scan) time per exam, seconds */
  scanSeconds: number | null;
}

export type DexaBeam = 'fan' | 'pencil';

export interface DexaParams {
  beam: DexaBeam;
  /** scattered air-kerma rate at 1 m from the scan centre during a scan, mGy/h (manufacturer's data) */
  scatterMGyPerH: number | null;
  /** highest tube potential the unit uses, kVp (sets the asymptotic HVL used for transmission) */
  kvp: number;
  exams: DexaExam[];
}

/** NCRP 147 Sec. 5.7 scatter rates at 1 m (upper values when the manufacturer's figure is not yet known). */
export const NCRP_DEXA_SCATTER: Record<DexaBeam, number> = { fan: 0.04, pencil: 0.002 };

/** Scatter-rate presets with their sources. */
export const DEXA_SCATTER_PRESETS: { id: string; label: string; beam: DexaBeam; mGyPerH: number; kvp: number; source: string }[] = [
  {
    id: 'ncrpFan',
    label: 'Fan beam, NCRP 147 (0.04 mGy/h at 1 m)',
    beam: 'fan',
    mGyPerH: 0.04,
    kvp: 140,
    source: 'NCRP 147 Sec. 5.7: a fan-beam scanner may generate scattered air-kerma rates of up to 0.04 mGy/h at 1 m.',
  },
  {
    id: 'ncrpPencil',
    label: 'Pencil beam, NCRP 147 (0.002 mGy/h at 1 m)',
    beam: 'pencil',
    mGyPerH: 0.002,
    kvp: 140,
    source: 'NCRP 147 Sec. 5.7: scattered radiation rates for pencil-beam scanners are around 2 × 10⁻³ mGy/h at 1 m.',
  },
  {
    id: 'hologicHorizon',
    label: 'Hologic Horizon A/W/C (< 0.01 mGy/h at 2 m → 0.04 at 1 m)',
    beam: 'fan',
    mGyPerH: 0.04,
    kvp: 140,
    source:
      'Hologic QDR Bone Densitometry System Technical Specifications Manual (MAN-11124 Rev. 001, 2024), Table 3: scans < 0.01 mGy/h at 2 m from the beam centre (Wi/Ci: from the table); inverse-squared to 1 m. Images (lateral) < 0.01 mGy/h at 3.5 m, i.e. up to 0.12 mGy/h at 1 m: enter that rate for imaging exams if used. Tube 100/140 kV.',
  },
];

export function defaultDexaParams(beam: DexaBeam = 'fan'): DexaParams {
  return {
    beam,
    scatterMGyPerH: NCRP_DEXA_SCATTER[beam],
    kvp: 140,
    // the NCRP 147 Sec. 5.7 example's scan times; replace with the manufacturer's times for the protocols used
    exams: [
      { id: 'spine', name: 'AP spine', perWeek: null, scanSeconds: 15 },
      { id: 'hip', name: 'Hip (femur)', perWeek: null, scanSeconds: 15 },
    ],
  };
}

export interface DexaWeekly {
  /** scattered air kerma at 1 m, mGy/week */
  kermaAt1m: number;
  /** beam-on hours per week */
  hours: number;
  /** exams per week */
  exams: number;
  errors: string[];
  text: string;
}

export function dexaWeeklyAt1m(q: DexaParams | undefined): DexaWeekly {
  const errors: string[] = [];
  const p = q ?? defaultDexaParams();
  const rows = (p.exams ?? []).filter((r) => (r.perWeek ?? 0) > 0);
  if (!(Number.isFinite(p.scatterMGyPerH) && (p.scatterMGyPerH ?? 0) > 0)) errors.push('Enter the scattered air-kerma rate at 1 m (mGy/h) for the DXA unit (Sources tab).');
  if (!rows.length) errors.push('Enter DXA exams per week for at least one exam type (Sources tab).');
  for (const r of rows) if (!((r.scanSeconds ?? 0) > 0)) errors.push(`Enter the scan time (s) for “${r.name || 'exam'}”.`);
  const ok = rows.filter((r) => (r.scanSeconds ?? 0) > 0);
  const hours = ok.reduce((s, r) => s + r.perWeek! * r.scanSeconds!, 0) / 3600;
  const rate = p.scatterMGyPerH ?? 0;
  const kermaAt1m = rate * hours;
  const exams = rows.reduce((s, r) => s + r.perWeek!, 0);
  const text =
    `${rate} mGy/h × (${ok.map((r) => `${r.perWeek} × ${r.scanSeconds} s`).join(' + ') || '0'}) = ${rate} mGy/h × ${+hours.toPrecision(3)} h = ` +
    `${+kermaAt1m.toPrecision(3)} mGy/wk at 1 m (${exams} exams/wk)`;
  return { kermaAt1m, hours, exams, errors, text };
}

/** Distance (m) at which the unshielded weekly scatter falls to P/T, or 0 if it is already below at the scan centre. */
export function dexaClearDistanceM(kermaAt1m: number, P: number, T = 1): number {
  if (!(kermaAt1m > 0) || !(P > 0) || !(T > 0)) return 0;
  return Math.sqrt((kermaAt1m * T) / P);
}

/**
 * NCRP 147 Sec. 5.7 caveat 2: the asymptotic (high-attenuation) HVL for the highest kVp, from the Archer primary-beam fit:
 * as x → ∞, B → e^(−αx), so the transmission is a single exponential with TVL = ln 10 / α (conservative: it is the
 * hardest part of the curve, so it overstates transmission through the first millimetres).
 */
export function asymptoticTvl(f: Fit | undefined | null): TvlFit | null {
  if (!f || !(Number.isFinite(f.alpha) && f.alpha > 0)) return null;
  const tvl = Math.LN10 / f.alpha;
  return { tvl1: tvl, tvl2: tvl };
}

export function dexaFit(kvpPrimary: { kvp: number; fits: Partial<Record<MaterialId, Fit>> }[], kvp: number, material: MaterialId): { fit: TxFit | null; kvp: number } {
  // the highest tabulated kVp at or above the unit's (conservative), else the highest available
  const rows = [...kvpPrimary].filter((r) => r.fits[material]).sort((a, b) => a.kvp - b.kvp);
  const row = rows.find((r) => r.kvp >= kvp) ?? rows[rows.length - 1];
  const f = row?.fits[material];
  // With β < 0 (wood in Table A.1) the full curve lies above e^(−αx) at every thickness, so the full curve is the
  // conservative one there; otherwise (β ≥ 0) e^(−αx) lies above the full curve.
  const fit = f && Number.isFinite(f.beta) && f.beta < 0 ? f : asymptoticTvl(f);
  return { fit, kvp: row?.kvp ?? kvp };
}
