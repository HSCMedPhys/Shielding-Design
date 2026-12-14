// NCRP Report No. 145 (2004), Radiation Protection in Dentistry, Appendix F: the "exact" barrier calculation.
//   Primary   K_P = K_W(V) · W · a_pt · U / d_P²                                   · B_P(x)          (F.11)
//   Scatter   K_S = a1(θ,V)·10⁻⁶ · K_W(V) · (1 − U) · W · (F / d_F²) / d_S²        · B_P(x)          (F.12)
//   Leakage   K_L = L / I_max · (1 − U) · W / d_L²                                 · e^(−0.693 x / x½) (F.15)
// with K_W (mGy per mA·min at 1 m) from Eq. F.8 (three-phase / constant potential / high frequency) or F.9
// (single phase), a1 from Eq. F.13, transmission fits from Tables F.4a / F.4b, and the leakage limit
// L = 1.46 × 10⁻² mGy/min (U.S., 0.1 R/h) or 4.17 × 10⁻³ mGy/min (IEC, 0.25 mGy/h). Like NCRP's Tables F.5–F.10,
// the housing is assumed to just meet the leakage limit at the operating kVp (conservative).
import type { KvpFit } from './kvpFits';
import type { DataTables, Fit, MaterialId } from './ncrp147';

export type DentalWaveform = 'cp' | '1ph';
export type DentalUnit = 'intraoral' | 'pano';

export interface DentalParams {
  unit: DentalUnit;
  /** highest clinically used kVp */
  kvp: number;
  waveform: DentalWaveform;
  /** mA·min per week */
  workload: number | null;
  /** patient + image receptor transmission (intraoral primary), Fig. F.4: 0.05–0.125 */
  apt: number;
  leakage: 'us' | 'iec';
  /** effective continuous leakage current, mA (max tube current × duty factor) */
  leakageMa: number;
  /** primary field area (cm²) at fieldDistM from the focal spot */
  fieldCm2: number;
  fieldDistM: number;
  /** scattering angle, degrees */
  scatterAngle: number;
}

export function defaultDentalParams(unit: DentalUnit): DentalParams {
  return unit === 'pano'
    ? // panoramic heads typically meet the leakage limit at 100 kVp, 15 mA, duty factor 1/20 (Sec. F.2.1.5)
      { unit, kvp: 90, waveform: 'cp', workload: null, apt: 0.1, leakage: 'us', leakageMa: 0.75, fieldCm2: 46, fieldDistM: 0.4, scatterAngle: 90 }
    : // Tables F.5–F.10 assumptions: 10 mA × 1/20 = 0.5 mA, 46 cm² at 40 cm (long cone), 90° scatter
      { unit, kvp: 70, waveform: 'cp', workload: null, apt: 0.1, leakage: 'us', leakageMa: 0.5, fieldCm2: 46, fieldDistM: 0.4, scatterAngle: 90 };
}

export const LEAKAGE_LIMIT = { us: 1.46e-2, iec: 4.17e-3 } as const; // mGy/min at 1 m

/** Air kerma per workload at 1 m, mGy per mA·min (Eqs. F.8 and F.9; valid 50–150 kVp). */
export function kermaPerWorkload(kvp: number, waveform: DentalWaveform): number {
  const v = kvp;
  return waveform === '1ph'
    ? -0.37 - 2.58e-3 * v + 5.37e-4 * v ** 2 - 1.02e-6 * v ** 3
    : 1.222 - 5.664e-2 * v + 1.227e-3 * v ** 2 - 3.136e-6 * v ** 3;
}

/** Scaled scatter fraction per unit beam area at 1 m, cm⁻² ×10⁶ (Eq. F.13). */
export function scatterFraction(thetaDeg: number, kvp: number): number {
  const t = thetaDeg;
  return 1.6e-2 * (kvp - 125) + 8.434 - 1.105e-1 * t + 9.828e-4 * t ** 2 - 1.741e-6 * t ** 3;
}

/** Table F.2 — use factors for intraoral units. */
export const DENTAL_USE_FACTORS = [
  { id: 'side', label: 'Side wall', U: 0.4 },
  { id: 'back', label: 'Back wall (behind the patient)', U: 0.2 },
  { id: 'front', label: 'Front wall (patient faces it)', U: 0 },
  { id: 'floorceil', label: 'Floor / ceiling', U: 0 },
] as const;

/** Table F.3 — estimated workloads (mA·min/week) per unit; intraoral = single phase, 40 cm cone, E-speed. */
export const DENTAL_WORKLOADS: { unit: DentalUnit; label: string; perWeek: number; byKvp: Record<50 | 70 | 90, number> }[] = [
  { unit: 'intraoral', label: 'Low volume (100 images/wk)', perWeek: 100, byKvp: { 50: 14, 70: 7.5, 90: 4.2 } },
  { unit: 'intraoral', label: 'Medium volume (200 images/wk)', perWeek: 200, byKvp: { 50: 28, 70: 15, 90: 8.3 } },
  { unit: 'intraoral', label: 'High volume (300 images/wk)', perWeek: 300, byKvp: { 50: 43, 70: 23, 90: 13 } },
  { unit: 'pano', label: 'Low volume (25 images/wk)', perWeek: 25, byKvp: { 50: 75, 70: 42, 90: 25 } },
  { unit: 'pano', label: 'Medium volume (50 images/wk)', perWeek: 50, byKvp: { 50: 150, 70: 83, 90: 50 } },
  { unit: 'pano', label: 'High volume (75 images/wk)', perWeek: 75, byKvp: { 50: 225, 70: 125, 90: 75 } },
];

/** Table F.3 workload at the unit's kVp: the tabulated kVp at or below it (more mAs at lower kVp = conservative). */
export function presetWorkload(row: (typeof DENTAL_WORKLOADS)[number], kvp: number): { value: number; kvpUsed: 50 | 70 | 90 } {
  const k: 50 | 70 | 90 = kvp >= 90 ? 90 : kvp >= 70 ? 70 : 50;
  return { value: row.byKvp[k], kvpUsed: k };
}

const f = (alpha: number, beta: number, gamma: number): Fit => ({ alpha, beta, gamma });

/** Table F.4a — three-phase / constant-potential (also high-frequency) units. */
export const DENTAL_FITS_CP: KvpFit[] = [
  { kvp: 50, fits: { lead: f(8.801, 27.28, 0.2957), concrete: f(0.09032, 0.1712, 0.2324), gypsum: f(0.03883, 0.0873, 0.5105), steel: f(1.817, 4.84, 0.4021), glass: f(0.09721, 0.1799, 0.4912), wood: f(0.01076, 0.001862, 1.17) } },
  { kvp: 60, fits: { lead: f(6.951, 24.89, 0.4198), concrete: f(0.06251, 0.1692, 0.2733), gypsum: f(0.02985, 0.07961, 0.6169), steel: f(1.183, 4.219, 0.4571), glass: f(0.07452, 0.1539, 0.5304), wood: f(0.009512, 0.0009672, 1.333) } },
  { kvp: 70, fits: { lead: f(5.369, 23.49, 0.5881), concrete: f(0.05087, 0.1696, 0.3847), gypsum: f(0.02302, 0.07163, 0.7299), steel: f(0.7149, 3.798, 0.5378), glass: f(0.05791, 0.1357, 0.5967), wood: f(0.00855, 0.000539, 1.194) } },
  { kvp: 80, fits: { lead: f(4.04, 21.69, 0.7187), concrete: f(0.04583, 0.1549, 0.4926), gypsum: f(0.01886, 0.06093, 0.8103), steel: f(0.4921, 3.428, 0.6427), glass: f(0.04955, 0.1208, 0.7097), wood: f(0.007903, 0.000864, 0.9703) } },
  { kvp: 90, fits: { lead: f(3.067, 18.83, 0.7726), concrete: f(0.04228, 0.1137, 0.469), gypsum: f(0.01633, 0.05039, 0.8585), steel: f(0.3971, 2.913, 0.7204), glass: f(0.0455, 0.1077, 0.8522), wood: f(0.007511, 0.001159, 1.081) } },
  { kvp: 100, fits: { lead: f(2.5, 15.28, 0.7557), concrete: f(0.03925, 0.08567, 0.4273), gypsum: f(0.01466, 0.04171, 0.8939), steel: f(0.3415, 2.42, 0.7645), glass: f(0.04278, 0.09466, 0.9791), wood: f(0.00723, 0.0009343, 1.309) } },
];

/** Table F.4b — single-phase units (Archer et al. 1994; no concrete data). */
export const DENTAL_FITS_1PH: KvpFit[] = [
  { kvp: 50, fits: { lead: f(6.046, 32.9, 0.2537), steel: f(1.642, 6.073, 0.4118), glass: f(0.08721, 0.2221, 0.443), gypsum: f(0.03856, 0.1078, 0.5047), wood: f(0.01131, 0.00377, 1.133) } },
  { kvp: 70, fits: { lead: f(4.241, 26.83, 0.4814), steel: f(0.7744, 5.243, 0.6268), glass: f(0.05713, 0.1693, 0.6117), gypsum: f(0.02245, 0.08524, 0.7112), wood: f(0.00901, 0.00161, 1.176) } },
  { kvp: 100, fits: { lead: f(2.029, 13.15, 0.4835), steel: f(0.3695, 3.663, 0.8572), glass: f(0.03984, 0.1058, 0.6793), gypsum: f(0.01478, 0.05277, 0.8006), wood: f(0.0072, 0.00095, 1.207) } },
];

export interface DentalData {
  fitsCP: KvpFit[];
  fits1ph: KvpFit[];
}
export const defaultDentalData = (): DentalData => ({ fitsCP: structuredClone(DENTAL_FITS_CP), fits1ph: structuredClone(DENTAL_FITS_1PH) });

/**
 * Transmission fit for a dental unit: the tabulated kVp at or above the unit's kVp (conservative). Single-phase
 * concrete (not measured by Archer et al.) uses the constant-potential fit, whose harder beam is conservative.
 */
export function dentalFit(data: DataTables, p: DentalParams, material: MaterialId): { fit: Fit | null; kvp: number; note: string | null } {
  const pick = (table: KvpFit[]) => {
    const rows = [...table].sort((a, b) => a.kvp - b.kvp);
    return rows.find((r) => r.kvp >= p.kvp - 1e-9) ?? rows[rows.length - 1];
  };
  const table = p.waveform === '1ph' ? data.dental.fits1ph : data.dental.fitsCP;
  let row = pick(table);
  let note: string | null = null;
  let fit = row?.fits[material] ?? null;
  if (!fit && p.waveform === '1ph') {
    row = pick(data.dental.fitsCP);
    fit = row?.fits[material] ?? null;
    if (fit) note = `no single-phase data for ${material}; the constant-potential fit is used (conservative)`;
  }
  if (row && p.kvp > row.kvp + 1e-9) note = `${p.kvp} kVp is above the tabulated range; the ${row.kvp} kVp fit is used`;
  return { fit, kvp: row?.kvp ?? p.kvp, note };
}

/** Unshielded weekly air kerma at 1 m from a dental unit, split by component. */
export function dentalAt1m(p: DentalParams, U: number): { primary: number; scatter: number; leakage: number; kw: number; a1: number } {
  const W = p.workload ?? 0;
  const kw = kermaPerWorkload(p.kvp, p.waveform);
  const a1 = scatterFraction(p.scatterAngle, p.kvp);
  return {
    kw,
    a1,
    primary: kw * W * p.apt * U,
    scatter: a1 * 1e-6 * kw * (1 - U) * W * (p.fieldCm2 / p.fieldDistM ** 2),
    leakage: p.leakageMa > 0 ? (LEAKAGE_LIMIT[p.leakage] / p.leakageMa) * (1 - U) * W : 0,
  };
}
