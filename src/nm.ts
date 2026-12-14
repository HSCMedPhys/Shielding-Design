// General nuclear medicine: SPECT / gamma camera rooms, injection rooms, uptake and waiting rooms, thyroid uptake
// rooms and radionuclide therapy rooms, for single-photon and therapy nuclides (Tc-99m, I-123, I-131, Tl-201, Ga-67,
// In-111, Lu-177).
//
// Same patient-source model as PET (AAPM TG-108 Eqs. 1–3, generalized), with each nuclide's own data:
//
//   D = Γ × N_w × A0 × f_void × f_body × F_delay × t × R_t / d²                                 (µSv/week)
//
//   Γ        effective dose rate at 1 m from an unshielded point source, µSv·m²/MBq·h (CNSC Radionuclide Information
//            Booklet, RIB: ICRP 116 fluence-to-effective-dose coefficients, AP geometry, photons > 15 keV, no air
//            attenuation). This is the constant used by CNSC REGDOC-2.5.6 Eq. 1.
//   f_void   fraction of the activity still in the patient at this location (1 = no credit for excretion)
//   f_body   patient self-attenuation (1 = none: a point source in air, as REGDOC-2.5.6 and Oumano et al. assume)
//   F_delay  e^(−0.693 t_delay/T½), decay from administration to arrival here
//   R_t      (1 − e^(−0.693 t/T½)) / (0.693 t/T½), decay during the stay (TG-108 Eq. 1); 1 when decay is ignored, as in
//            the REGDOC-2.5.6 and Oumano worked examples
//
// Transmission, chosen in Project › Data tables:
//  • 'cnsc' (default, every nuclide): broad-beam first and second tenth-value layers from the RIB (NIST attenuation
//    coefficients with ANSI/ANS-6.4.3 buildup, ordinary concrete 2.3 g/cm³), REGDOC-2.5.6 Eq. 1:
//      B(x) = 10^(−x/TVL1)                       for x ≤ TVL1
//      B(x) = 0.1 × 10^(−(x − TVL1)/TVL2)         for x > TVL1
//  • 'mc': Archer fits to Monte Carlo (GATE / MCNP6) broad-beam transmission of deep dose equivalent from Oumano et al.,
//    J Appl Clin Med Phys 2025;26(5):e70084, Table 2 (Tc-99m, I-131, Lu-177; lead, normal-weight concrete 2.3 g/cm³,
//    A514 steel, gypsum, glass). Nuclides or materials without a Monte Carlo fit fall back to the RIB TVLs.
import type { Fit, MaterialId, TableFit, TvlFit } from './ncrp147';

export type NmNuclideId = 'Tc99m' | 'I123' | 'I131' | 'Tl201' | 'Ga67' | 'In111' | 'Lu177' | 'Sm153' | 'Xe133';

/**
 * Patient self-shielding: fraction of the penetrating emission energy that leaves the whole body, from the MIRD
 * whole-body S-value × mass against the ICRP 107 penetrating energy per decay (Wendt RE, Considerations for the
 * shielding of nuclear medicine and PET facilities, AAPM Annual Meeting 2020, slide 8). Wendt measured 0.59 in 200
 * I-131 patients against 0.64 here. The app's default stays 1 (no credit); these are the cited values to use when a
 * credit is taken.
 */
export const WENDT_SELF_SHIELDING: Partial<Record<NmNuclideId, number>> = {
  Ga67: 0.642,
  I123: 0.575,
  In111: 0.618,
  Tc99m: 0.622,
  Tl201: 0.652,
  I131: 0.64,
  Lu177: 0.661,
  Sm153: 0.532,
};
export const WENDT_REF =
  'Wendt RE. Considerations for the shielding of nuclear medicine and PET facilities. AAPM Annual Meeting, July 2020 (handout).';

/** RIB shielding information (mm): first and second half- and tenth-value layers */
export interface LayerSet {
  hvl1: number;
  hvl2: number;
  tvl1: number;
  tvl2: number;
}

export interface NmNuclideData {
  name: string;
  /** physical half-life, hours */
  halfLifeH: number;
  /** effective dose rate at 1 m, µSv·m²/MBq·h (RIB "Effective dose rate at 1 m", mSv/h per MBq × 1000) */
  gamma: number;
  /** principal photons, for display */
  photons: string;
  /** RIB broad-beam layers for lead, steel and concrete (mm) */
  layers: Partial<Record<MaterialId, LayerSet>>;
  /** Monte Carlo Archer fits (Oumano et al. 2025, Table 2), α β in mm⁻¹ */
  mc?: Partial<Record<MaterialId, Fit>>;
  /** lead only, for nuclides not in the RIB: Smith & Stabin (2012) broad-beam HVL, QVL, TVL, CVL, MVL (mm) */
  leadTable?: TableFit;
  /** source of Γ and the layers */
  ref: string;
  /** typical adult administered activity for a new source, MBq (edit to the site's protocols) */
  typicalMBq: number;
}

export type NmBasis = 'cnsc' | 'mc';

export interface NmData {
  nuclides: Record<NmNuclideId, NmNuclideData>;
  basis: NmBasis;
}

const RIB_2023 = 'CNSC Radionuclide Information Booklet (Jan. 2023, v7.1)';
const RIB_2016 = 'CNSC Radionuclide Information Booklet (Aug. 2016) — Ga-67 is not in the 2023 edition';
const L = (hvl1: number, hvl2: number, tvl1: number, tvl2: number): LayerSet => ({ hvl1, hvl2, tvl1, tvl2 });
const F = (alpha: number, beta: number, gamma: number): Fit => ({ alpha, beta, gamma });

/**
 * Smith DS, Stabin MG, Health Phys 2012;102(3):271–291 (Table 1, corrected: github.com/davidssmith/erc results/table1.csv):
 * exposure rate constants (15 keV cutoff) and broad-beam lead layers (Shimizu buildup), for nuclides the RIB lacks.
 *
 * Γ (effective dose) is derived: Γ_R (R·cm²/mCi·h) → air kerma (8.764 mGy/R; 1 R·cm²/mCi·h = 0.02369 µGy·m²/MBq·h),
 * × SS_E_PER_KA. For the RIB nuclides in this app, RIB effective dose ÷ Smith & Stabin air kerma ranges 0.70 (I-123) to
 * 1.37 (Tl-201, 69–80 keV x-rays, the nearest in energy to Xe-133); 1.4 covers them all (conservative).
 */
export const SS_E_PER_KA = 1.4;
const SS_REF =
  'Smith & Stabin, Health Phys 2012 (Wendt ref. 1): Γ = exposure-rate constant as air kerma × 1.4 (derived, conservative); lead layers only';
export const ssGamma = (gammaR: number) => +(gammaR * ((8.764e-3 * 1e-4) / 37) * 1e6 * SS_E_PER_KA).toPrecision(4);
const ssLead = (hvl: number, qvl: number, tvl: number, cvl: number, mvl: number): TableFit => ({
  points: [
    [hvl, 0.5],
    [qvl, 0.25],
    [tvl, 0.1],
    [cvl, 0.01],
    [mvl, 0.001],
  ],
});

export function defaultNmData(): NmData {
  return {
    basis: 'cnsc',
    nuclides: {
      Tc99m: {
        name: 'Tc-99m',
        halfLifeH: 6.01,
        gamma: 0.01853,
        photons: '140.5 keV (89%)',
        layers: { lead: L(0.4, 0.3, 1.1, 1.0), steel: L(8.1, 5.3, 19.8, 15.4), concrete: L(84.3, 30.5, 151.0, 83.2) },
        mc: {
          lead: F(2.558, 1.01, 4.344),
          concrete: F(0.03102, -0.01729, 0.3622),
          steel: F(0.1581, -0.04346, 0.2602),
          gypsum: F(0.009549, -0.005312, 1.43),
          glass: F(0.03419, -0.02009, 0.3076),
        },
        ref: RIB_2023,
        typicalMBq: 925,
      },
      I123: {
        name: 'I-123',
        halfLifeH: 13.22,
        gamma: 0.02963,
        photons: '159 keV (83%), 27–31 keV x-rays; 529 keV (1.4%) sets the deep TVL',
        layers: { lead: L(0.059, 0.591, 1.4, 12.3), steel: L(4.8, 8.6, 23.7, 36.1), concrete: L(58.9, 41.3, 144.5, 105.3) },
        ref: RIB_2023,
        typicalMBq: 370,
      },
      I131: {
        name: 'I-131',
        halfLifeH: 8.023 * 24,
        gamma: 0.05471,
        photons: '364 keV (81%), 637 keV (7%)',
        layers: { lead: L(3.9, 3.1, 11.6, 16.8), steel: L(32, 14.2, 63.5, 41.8), concrete: L(118, 49.8, 225.9, 134.1) },
        mc: {
          lead: F(0.1082, 0.2072, 0.5385),
          concrete: F(0.02062, -0.0122, 0.4179),
          steel: F(0.05786, -0.02574, 0.8742),
          glass: F(0.02191, -0.01319, 0.4497),
        },
        ref: RIB_2023,
        typicalMBq: 185,
      },
      Tl201: {
        name: 'Tl-201',
        halfLifeH: 3.04 * 24,
        gamma: 0.01459,
        photons: '69–80 keV Hg x-rays, 167 keV (10%)',
        layers: { lead: L(0.3, 0.25, 1.0, 1.13), steel: L(2.5, 4.0, 14.8, 20.1), concrete: L(56.0, 26.8, 118.2, 89.0) },
        ref: RIB_2023,
        typicalMBq: 148,
      },
      Ga67: {
        name: 'Ga-67',
        halfLifeH: 3.26 * 24,
        gamma: 0.02254,
        photons: '93 keV (39%), 185 keV (21%), 300 keV (17%)',
        layers: { lead: L(1.3, 1.7, 5.8, 9.9), steel: L(21, 12, 48, 37), concrete: L(103, 41, 194, 118) },
        ref: RIB_2016,
        typicalMBq: 296,
      },
      In111: {
        name: 'In-111',
        halfLifeH: 2.8 * 24,
        gamma: 0.06325,
        photons: '171 keV (91%), 245 keV (94%)',
        layers: { lead: L(0.6, 0.9, 2.7, 3.2), steel: L(13.5, 9.8, 35.1, 27.8), concrete: L(84.5, 40.5, 171.3, 105.0) },
        ref: RIB_2023,
        typicalMBq: 222,
      },
      Lu177: {
        name: 'Lu-177',
        halfLifeH: 6.65 * 24,
        gamma: 0.004935,
        photons: '208 keV (10%), 113 keV (6%)',
        layers: { lead: L(0.8, 0.73, 2.5, 2.77), steel: L(15.9, 8.9, 35.8, 25.9), concrete: L(98.9, 36.6, 179.1, 101.3) },
        mc: {
          lead: F(0.3855, 1.071, 0.2822),
          concrete: F(0.02477, -0.01173, 0.4404),
          steel: F(0.0797, 2.243, 28.74),
          gypsum: F(0.009594, -0.003783, 0.3739),
          glass: F(0.02456, -0.01197, 0.648),
        },
        ref: RIB_2023,
        typicalMBq: 7400,
      },
      // Not in the CNSC RIB: Smith & Stabin (2012), lead only (steel and concrete are blocked until entered).
      Sm153: {
        name: 'Sm-153',
        halfLifeH: 46.28,
        gamma: ssGamma(0.481),
        photons: '103 keV (29%), 41–48 keV x-rays',
        layers: {},
        leadTable: ssLead(0.0876, 0.204, 0.432, 1.67, 17.6),
        ref: SS_REF,
        typicalMBq: 2590,
      },
      Xe133: {
        name: 'Xe-133',
        halfLifeH: 5.2475 * 24,
        gamma: ssGamma(0.568),
        photons: '81 keV (37%), 31 keV x-rays',
        layers: {},
        leadTable: ssLead(0.0379, 0.0982, 0.4, 1.35, 2.29),
        ref: SS_REF,
        typicalMBq: 555,
      },
    },
  };
}

/** Oumano et al. 2025 Table 3: Monte Carlo fractional-value layers (mm) at B = 0.5, 0.25, 0.1, 0.01, 0.001. */
export const OUMANO_TABLE_3: { nuclide: NmNuclideId; material: MaterialId; layers: [number, number, number, number, number] }[] = [
  { nuclide: 'Tc99m', material: 'lead', layers: [0.243, 0.512, 0.87, 1.77, 2.67] },
  { nuclide: 'Tc99m', material: 'gypsum', layers: [115, 199, 299, 542, 783] },
  { nuclide: 'Tc99m', material: 'concrete', layers: [44.3, 80.6, 122, 211, 291] },
  { nuclide: 'Tc99m', material: 'steel', layers: [5.86, 11.4, 18.4, 34.8, 50.4] },
  { nuclide: 'Tc99m', material: 'glass', layers: [43.3, 78.8, 119, 204, 279] },
  { nuclide: 'Lu177', material: 'lead', layers: [0.511, 1.1, 1.99, 4.91, 8.76] },
  { nuclide: 'Lu177', material: 'gypsum', layers: [111, 210, 329, 599, 851] },
  { nuclide: 'Lu177', material: 'concrete', layers: [47.5, 87.5, 134, 239, 336] },
  { nuclide: 'Lu177', material: 'steel', layers: [7.23, 15.9, 27.4, 56.3, 85.2] },
  { nuclide: 'Lu177', material: 'glass', layers: [46.8, 84.5, 128, 228, 323] },
  { nuclide: 'I131', material: 'lead', layers: [2.48, 5.54, 10.5, 26.8, 46.3] },
  { nuclide: 'I131', material: 'concrete', layers: [69.7, 124, 186, 317, 435] },
  { nuclide: 'I131', material: 'steel', layers: [18.1, 32.8, 50.2, 91.1, 131] },
  { nuclide: 'I131', material: 'glass', layers: [66.2, 117, 174, 296, 406] },
];

export interface NmFitInfo {
  fit: Fit | TvlFit | TableFit | null;
  /** which data set supplied the fit */
  basis: NmBasis | null;
  note: string | null;
}

/** Transmission model for a nuclide and material under the project's basis (Monte Carlo falls back to RIB TVLs). */
export function nmFit(data: NmData, nuclide: NmNuclideId, material: MaterialId): NmFitInfo {
  const n = data.nuclides[nuclide];
  if (!n) return { fit: null, basis: null, note: null };
  const mc = n.mc?.[material];
  if (data.basis === 'mc' && mc) return { fit: mc, basis: 'mc', note: null };
  const l = n.layers[material];
  if (l) {
    return {
      fit: { tvl1: l.tvl1, tvl2: l.tvl2 },
      basis: 'cnsc',
      note: data.basis === 'mc' ? `No Monte Carlo fit for ${n.name} in this material (Oumano et al. 2025): RIB tenth-value layers used.` : null,
    };
  }
  if (mc) return { fit: mc, basis: 'mc', note: `${n.name}: the RIB has no layers for this material; Oumano et al. 2025 Monte Carlo fit used.` };
  if (material === 'lead' && n.leadTable)
    return { fit: n.leadTable, basis: 'cnsc', note: `${n.name} is not in the RIB: Smith & Stabin (2012) broad-beam lead layers used.` };
  return { fit: null, basis: null, note: null };
}

export function nmBasisLabel(basis: NmBasis): string {
  return basis === 'mc'
    ? 'Archer fits to Monte Carlo broad-beam transmission (Oumano et al., JACMP 2025, Table 2); RIB TVLs where none'
    : 'CNSC RIB broad-beam first/second tenth-value layers (REGDOC-2.5.6 Eq. 1)';
}

export interface NmParams {
  nuclide: NmNuclideId;
  /** administered activity per patient (or activity of the source), MBq */
  activityMBq: number | null;
  /** time from administration until the patient arrives here, h */
  delayH: number;
  /** time each patient spends here, h */
  durationH: number | null;
  /** fraction of the activity left in the patient here (1 = no credit for excretion) */
  voidFraction: number;
  /** patient self-attenuation as a transmission factor (1 = none, point source in air) */
  bodyTransmission: number;
  /** correct for decay during the stay (TG-108 R_t). Off reproduces REGDOC-2.5.6 / Oumano hand calculations. */
  decay: boolean;
  /** most patients here at once, for the 20 µSv-in-any-hour check */
  simultaneous: number;
}

export type NmPreset = 'injection' | 'uptake' | 'camera' | 'thyroid' | 'therapy';

/** Typical outpatient bone-scan flow with Tc-99m (edit to the site's protocols). */
export const NM_DEFAULTS = { activityMBq: 925, injectionH: 0.1, waitH: 2, imagingH: 0.5 } as const;

export function defaultNmParams(preset: NmPreset = 'camera'): NmParams {
  const base: NmParams = {
    nuclide: 'Tc99m',
    activityMBq: NM_DEFAULTS.activityMBq,
    delayH: 0,
    durationH: NM_DEFAULTS.imagingH,
    voidFraction: 1,
    bodyTransmission: 1,
    decay: true,
    simultaneous: 1,
  };
  switch (preset) {
    case 'injection':
      return { ...base, durationH: NM_DEFAULTS.injectionH };
    case 'uptake':
      return { ...base, durationH: NM_DEFAULTS.waitH, simultaneous: 2 };
    case 'thyroid':
      // thyroid uptake probe: 7.4 MBq I-123 measured at about 4 h (and 24 h), ~15 min at the probe
      return { ...base, nuclide: 'I123', activityMBq: 7.4, delayH: 4, durationH: 0.25 };
    case 'therapy':
      // Lu-177 DOTATATE: 7.4 GBq, about 4 h in the treatment room (Oumano et al. 2025 example)
      return { ...base, nuclide: 'Lu177', activityMBq: 7400, durationH: 4 };
    default:
      return { ...base, delayH: NM_DEFAULTS.waitH };
  }
}

export const NM_PRESETS: { id: NmPreset; label: string; name: string; help: string }[] = [
  { id: 'injection', label: 'Injection room', name: 'Injection room', help: 'Tc-99m 925 MBq, from administration, 6 min per patient.' },
  { id: 'uptake', label: 'Uptake / waiting', name: 'Injected-patient waiting', help: 'Tc-99m 925 MBq, from administration, 2 h; up to 2 patients at once.' },
  { id: 'camera', label: 'SPECT / gamma camera', name: 'SPECT / gamma camera', help: 'Tc-99m 925 MBq, imaged 2 h after injection for 30 min.' },
  { id: 'thyroid', label: 'Thyroid uptake', name: 'Thyroid uptake probe', help: 'I-123 7.4 MBq, measured 4 h after the capsule, 15 min per patient.' },
  { id: 'therapy', label: 'Lu-177 therapy', name: 'Lu-177 therapy room', help: 'Lu-177 7.4 GBq, 4 h in the room after infusion.' },
];

const decayFactor = (tH: number, T12: number) => Math.exp((-Math.LN2 * Math.max(0, tH)) / T12);
const reductionFactor = (tH: number, T12: number) => {
  if (!(tH > 0)) return 1;
  const x = (Math.LN2 * tH) / T12;
  return (1 - Math.exp(-x)) / x;
};

export interface NmWeekly {
  /** weekly dose at 1 m, mSv·m² */
  doseAt1m: number;
  /** worst single hour at 1 m, mSv·m², `simultaneous` patients */
  hourAt1m: number;
  fDelay: number;
  Rt: number;
  errors: string[];
  warnings: string[];
  text: string;
}

const r3 = (v: number) => +v.toPrecision(3);

/** Weekly dose at 1 m from one nuclear medicine source location. N = patients (or administrations) per week. */
export function nmWeeklyAt1m(p: NmParams | undefined, N: number | null, data: NmData): NmWeekly {
  const errors: string[] = [];
  const warnings: string[] = [];
  const q = p ?? defaultNmParams();
  const n = data.nuclides[q.nuclide];
  if (!n) errors.push('Unknown radionuclide.');
  if (!(q.activityMBq && q.activityMBq > 0)) errors.push('Enter the administered activity per patient (MBq).');
  if (!(q.durationH && q.durationH > 0)) errors.push('Enter the time each patient spends at this location.');
  if (!(N && N > 0)) errors.push('Enter the number of patients per week (N).');
  if (!(q.delayH >= 0)) errors.push('Time from administration must be zero or more.');
  if (!(q.voidFraction > 0 && q.voidFraction <= 1)) errors.push('Fraction of activity remaining must be between 0 and 1.');
  if (!(q.bodyTransmission > 0 && q.bodyTransmission <= 1)) errors.push('Patient self-attenuation (transmission) must be between 0 and 1.');
  if (n && !(n.gamma > 0)) errors.push(`Enter the dose-rate constant Γ for ${n.name} in Project › Data tables › Nuclear medicine.`);
  const empty = { doseAt1m: 0, hourAt1m: 0, fDelay: 1, Rt: 1, errors, warnings, text: '' };
  if (errors.length) return empty;
  const T12 = n.halfLifeH;
  const t = q.durationH!;
  const fDelay = decayFactor(q.delayH, T12);
  const Rt = q.decay ? reductionFactor(t, T12) : 1;
  const k = n.gamma * q.activityMBq! * q.voidFraction * q.bodyTransmission * fDelay;
  const perPatient = k * t * Rt; // µSv·m²
  const t1 = Math.min(1, t);
  const hour = (q.simultaneous || 1) * k * t1 * (q.decay ? reductionFactor(t1, T12) : 1);
  const parts = [
    `Γ ${n.gamma} µSv·m²/MBq·h`,
    `${N} pt/wk`,
    `${q.activityMBq} MBq ${n.name}`,
    ...(q.voidFraction < 1 ? [`${q.voidFraction} remaining`] : []),
    ...(q.bodyTransmission < 1 ? [`body ${q.bodyTransmission}`] : []),
    ...(q.delayH > 0 ? [`decay before arrival ${r3(fDelay)} (${r3(q.delayH * 60)} min)`] : []),
    `${r3(t * 60)} min`,
    q.decay ? `R_t ${r3(Rt)}` : 'no decay during stay',
  ];
  return {
    doseAt1m: (perPatient * N!) / 1000,
    hourAt1m: hour / 1000,
    fDelay,
    Rt,
    errors,
    warnings,
    text: `${parts.join(' × ')} = ${r3(perPatient * N!)} µSv/wk at 1 m`,
  };
}

/** REGDOC-2.5.6 Eq. 1 dose rate (µSv/h) at d metres behind x mm of a material with TVL1 / TVL2. */
export function cnscDoseRate(gamma: number, activityMBq: number, dM: number, xMm: number, tvl1: number, tvl2: number): number {
  const B = xMm <= tvl1 ? Math.pow(10, -xMm / tvl1) : 0.1 * Math.pow(10, -(xMm - tvl1) / tvl2);
  return (gamma * activityMBq * B) / (dM * dM);
}
