// PET and PET/CT facilities: AAPM Task Group 108 (Madsen et al., Med Phys 2006;33:4–15).
//
// The patient is the source. For each place a patient stays after injection (uptake bay, scanner, post-scan
// waiting…), the weekly dose at distance d is (TG-108 Eqs. 2, 3 and 9, generalized):
//
//   D = Γp × N_w × A0 × f_void × F_delay × t × R_t / d²                                       (µSv/week)
//
//   Γp       patient dose-rate constant at 1 m. TG-108 recommends 0.092 µSv·m²/MBq·h for F-18 immediately after
//            administration: the 0.143 effective-dose-equivalent constant (Table II, ANSI/ANS-6.1.1-1991) reduced by an
//            effective body absorption factor of 0.36. This app uses the newer F-18 constant 0.148 (Wendt, AAPM 2020;
//            ANSI/ANS-6.1.1-1991 is obsolete), so Γp = 0.148 × 0.64 = 0.0947. Other nuclides: Γ (Table II) × (1 − 0.36).
//            Unattenuated sources (e.g. a syringe or vial) use Γ itself.
//   A0       administered activity per patient (MBq)
//   f_void   0.85 when the patient has voided before this location (≈15% of the activity is excreted; imaging)
//   F_delay  exp(−0.693 t_delay / T½): decay from injection to arrival here (F_U for the scanner, t_delay = t_U)
//   t        time the patient spends here (h): t_U in the uptake room, t_I on the scanner
//   R_t      1.443 × (T½ / t) × [1 − exp(−0.693 t / T½)] (Eq. 1): decay during the stay
//
// The required transmission is B = P / (T × ΣD) (Eqs. 4–8, 10–12), solved with the Archer fits to Simpkin's
// Monte Carlo broad-beam 511 keV transmission (Table V; Table IV tabulates the data). TG-108 gives data for lead,
// concrete (2.35 g/cm³) and iron only. P is 20 µSv/week (uncontrolled) or 100 µSv/week (controlled, ALARA).
//
// Extending to general nuclear medicine: the same patient-source model applies to Tc-99m, I-131, Ga-67, In-111,
// Tl-201 etc. It needs, per nuclide, Γ and an attenuation basis (self-absorption), and transmission data at that
// nuclide's photon energies (e.g. NCRP 124 / Simpkin or DIN 6844-3 fits). `PetData.nuclides` and `fits` would become
// per-nuclide tables keyed by photon spectrum instead of one 511 keV set.
import type { Fit, MaterialId, TvlFit } from './ncrp147';
import type { LayerSet } from './nm';

export type PetNuclideId = 'F18' | 'C11' | 'N13' | 'O15' | 'Ga68' | 'Cu64' | 'Rb82' | 'I124' | 'Zr89';

/**
 * Nuclides with photons above 511 keV. The TG-108 511 keV transmission data underestimate the shielding they need
 * (TG-108; Wendt, AAPM 2020: I-124, Zr-89 and Y-86 need far more lead per HVL, and Ga-68 and Rb-82 more at deep
 * transmission), so their barriers are solved only with their own broad-beam TVLs (CNSC RIB, REGDOC-2.5.6 Eq. 1).
 * Until those are entered in Project › Data tables, the barrier is not solved (fail safe).
 */
export const HIGH_ENERGY_PET: ReadonlySet<PetNuclideId> = new Set<PetNuclideId>(['Ga68', 'Cu64', 'Rb82', 'I124', 'Zr89']);

export interface PetNuclideData {
  name: string;
  /** half-life, minutes (TG-108 Table I) */
  halfLifeMin: number;
  /** effective dose equivalent rate constant, µSv·m²/MBq·h (TG-108 Table II, ANSI/ANS-6.1.1-1991) */
  gamma: number;
  /** non-511 keV photons that the 511 keV transmission data do not cover (Table I) */
  otherPhotons?: string;
  /** broad-beam first/second layers for the whole spectrum (mm), CNSC RIB; required for HIGH_ENERGY_PET nuclides */
  layers?: Partial<Record<MaterialId, LayerSet>>;
  /** source of Γ / layers when not TG-108 */
  ref?: string;
}

export interface PetData {
  nuclides: Record<PetNuclideId, PetNuclideData>;
  /** TG-108 recommended patient dose-rate constant for F-18 immediately after administration, µSv·m²/MBq·h */
  patientConstantF18: number;
  /** effective body absorption factor (0.36) for other nuclides */
  bodyAbsorption: number;
  /** fraction of activity left after the patient voids (0.85) */
  voidFraction: number;
  /** Archer fits to the 511 keV broad-beam transmission (Table V), α and β in mm⁻¹ */
  fits: Partial<Record<MaterialId, Fit>>;
}

const RIB_LAYERS = 'Layers: CNSC Radionuclide Information Booklet (Jan. 2023, v7.1)';
const L = (hvl1: number, hvl2: number, tvl1: number, tvl2: number): LayerSet => ({ hvl1, hvl2, tvl1, tvl2 });

/** TG-108's own F-18 values (Table II and the dose-rate section), to reproduce the report's worked examples. */
export const TG108_F18 = { gamma: 0.143, patientConstantF18: 0.092 } as const;

export function defaultPetData(): PetData {
  return {
    nuclides: {
      // Wendt (AAPM 2020) 0.148, replacing TG-108 Table II's 0.143, which rests on ANSI/ANS-6.1.1-1991 (obsolete organ
      // weighting factors). The higher value is also the conservative one.
      F18: { name: 'F-18', halfLifeMin: 109.8, gamma: 0.148 },
      C11: { name: 'C-11', halfLifeMin: 20.4, gamma: 0.148 },
      N13: { name: 'N-13', halfLifeMin: 10.0, gamma: 0.148 },
      O15: { name: 'O-15', halfLifeMin: 2.0, gamma: 0.148 },
      // High-energy nuclides: their own broad-beam layers (CNSC RIB, Jan. 2023 v7.1, as printed). A blank pair blocks
      // that material.
      Ga68: {
        name: 'Ga-68',
        halfLifeMin: 68.3,
        gamma: 0.134,
        otherPhotons: '1077 keV (3.2%)',
        layers: { lead: L(7.2, 4.8, 18.3, 18.6), steel: L(36.3, 16.7, 72.9, 46.7), concrete: L(121.4, 55.8, 242.0, 148.0) },
        ref: RIB_LAYERS,
      },
      Cu64: {
        name: 'Cu-64',
        halfLifeMin: 12.7 * 60,
        gamma: 0.029,
        otherPhotons: '1346 keV (0.5%)',
        // CNSC Radionuclide Information Booklet (Jan. 2023, v7.1), Cu-64
        layers: { lead: L(7.1, 4.8, 18.2, 19.4), steel: L(36.3, 16.7, 72.9, 47.0), concrete: L(121.4, 55.8, 242.0, 148.8) },
        ref: RIB_LAYERS,
      },
      Rb82: {
        name: 'Rb-82',
        halfLifeMin: 76 / 60,
        gamma: 0.159,
        otherPhotons: '776 keV (13%)',
        layers: { lead: L(7.4, 5.0, 19.1, 19.5), steel: L(36.4, 16.9, 73.6, 47.6), concrete: L(121.4, 56.6, 243.5, 150.0) },
        ref: RIB_LAYERS,
      },
      I124: {
        name: 'I-124',
        halfLifeMin: 4.2 * 24 * 60,
        gamma: 0.185,
        otherPhotons: '603 keV (62%), 1693 keV (30%)',
        layers: { lead: L(9.7, 9.7, 35.1, 47.5), steel: L(35.8, 21.4, 83.6, 68.5), concrete: L(115.4, 69.2, 266.7, 207.0) },
        ref: RIB_LAYERS,
      },
      // Not in TG-108: half-life, Γ (effective dose rate at 1 m) and layers all from the CNSC RIB (Jan. 2023, v7.1)
      Zr89: {
        name: 'Zr-89',
        halfLifeMin: 3.267 * 24 * 60,
        gamma: 0.1543,
        otherPhotons: '909 keV (99%)',
        layers: { lead: L(12.4, 9.4, 34.0, 29.8), steel: L(37.9, 21.2, 84.5, 58.7), concrete: L(120.0, 68.0, 267.1, 179.4) },
        ref: 'Not in TG-108: half-life, Γ and layers from the CNSC Radionuclide Information Booklet (Jan. 2023, v7.1)',
      },
    },
    // 0.148 × (1 − 0.36) = 0.0947 (TG-108's 0.092 is 0.143 × 0.64)
    patientConstantF18: 0.0947,
    bodyAbsorption: 0.36,
    voidFraction: 0.85,
    // Table V gives α, β in cm⁻¹; here mm⁻¹. Iron is used for steel.
    fits: {
      lead: { alpha: 0.1543, beta: -0.04408, gamma: 2.136 },
      concrete: { alpha: 0.01539, beta: -0.01161, gamma: 2.0752 },
      steel: { alpha: 0.05704, beta: -0.03063, gamma: 0.6326 },
    },
  };
}

export interface PetFitInfo {
  fit: Fit | TvlFit | null;
  /** 'tg108' 511 keV fits, or 'layers' (the nuclide's own TVLs) */
  basis: 'tg108' | 'layers' | null;
  /** why no fit, when fit is null */
  error: string | null;
}

/** Transmission model for a PET nuclide in a material: TG-108 511 keV fits, or the nuclide's own TVLs if it has high-energy photons. */
export function petFit(data: PetData, nuclide: PetNuclideId, material: MaterialId): PetFitInfo {
  const n = data.nuclides[nuclide];
  if (HIGH_ENERGY_PET.has(nuclide)) {
    const l = n?.layers?.[material];
    if (l && Number.isFinite(l.tvl1) && Number.isFinite(l.tvl2) && l.tvl1 > 0 && l.tvl2 > 0)
      return { fit: { tvl1: l.tvl1, tvl2: l.tvl2 }, basis: 'layers', error: null };
    return {
      fit: null,
      basis: null,
      error: `${n?.name ?? nuclide} emits ${n?.otherPhotons ?? 'photons above 511 keV'}: the TG-108 511 keV data underestimate the shielding it needs, so this barrier is solved only with its own broad-beam TVL₁ / TVL₂ for ${material} (CNSC Radionuclide Information Booklet). Enter them in Project › Data tables › PET.`,
    };
  }
  const f = data.fits[material];
  if (f) return { fit: f, basis: 'tg108', error: null };
  return {
    fit: null,
    basis: null,
    error: 'TG-108 gives 511 keV transmission data for lead, concrete and iron (steel) only — solve this barrier for one of those, and enter other layers as existing shielding.',
  };
}

/** TG-108 Table IV: Monte Carlo broad-beam transmission at 511 keV (lead in mm; concrete and iron in cm). */
export const TG108_TABLE_IV: { t: number; lead: number; concrete: number; iron: number | null }[] = [
  { t: 0, lead: 1, concrete: 1, iron: 1 },
  { t: 1, lead: 0.8912, concrete: 0.9583, iron: 0.7484 },
  { t: 2, lead: 0.7873, concrete: 0.9088, iron: 0.5325 },
  { t: 3, lead: 0.6905, concrete: 0.8519, iron: 0.3614 },
  { t: 4, lead: 0.6021, concrete: 0.7889, iron: 0.2353 },
  { t: 5, lead: 0.5227, concrete: 0.7218, iron: 0.1479 },
  { t: 6, lead: 0.4522, concrete: 0.6528, iron: 0.0905 },
  { t: 7, lead: 0.3903, concrete: 0.5842, iron: 0.0542 },
  { t: 8, lead: 0.3362, concrete: 0.518, iron: 0.0319 },
  { t: 9, lead: 0.2892, concrete: 0.4558, iron: 0.0186 },
  { t: 10, lead: 0.2485, concrete: 0.3987, iron: 0.0107 },
  { t: 12, lead: 0.1831, concrete: 0.3008, iron: 0.0035 },
  { t: 14, lead: 0.1347, concrete: 0.2243, iron: 0.0011 },
  { t: 16, lead: 0.099, concrete: 0.1662, iron: 0.0004 },
  { t: 18, lead: 0.0728, concrete: 0.1227, iron: 0.0001 },
  { t: 20, lead: 0.0535, concrete: 0.0904, iron: null },
  { t: 25, lead: 0.0247, concrete: 0.0419, iron: null },
  { t: 30, lead: 0.0114, concrete: 0.0194, iron: null },
  { t: 40, lead: 0.0024, concrete: 0.0042, iron: null },
  { t: 50, lead: 0.0005, concrete: 0.0009, iron: null },
];

export interface PetParams {
  nuclide: PetNuclideId;
  /** administered activity per patient, MBq */
  activityMBq: number | null;
  /** time from injection until the patient arrives at this location, h (scanner: the uptake time t_U) */
  delayH: number;
  /** time each patient spends at this location, h (uptake room: t_U; scanner: t_I) */
  durationH: number | null;
  /** the patient voids before this location (activity × 0.85) */
  voided: boolean;
  /** source is a patient (body absorption applies); false for an unattenuated syringe, vial or point source */
  patient: boolean;
  /** fractional dose reduction credited to the scanner gantry (0 = none, TG-108's conservative approach) */
  gantryCredit: number;
  /** most patients at this location at once, for the 20 µSv-in-any-hour check */
  simultaneous: number;
}

export type PetPreset = 'uptake' | 'scanner' | 'post' | 'rb82';

/** TG-108 example assumptions: 555 MBq (15 mCi) F-18 FDG, 60 min uptake, 30 min imaging. */
export const TG108_DEFAULTS = { activityMBq: 555, uptakeH: 1, imagingH: 0.5 } as const;

export function defaultPetParams(preset: PetPreset = 'uptake'): PetParams {
  const base: PetParams = {
    nuclide: 'F18',
    activityMBq: TG108_DEFAULTS.activityMBq,
    delayH: 0,
    durationH: TG108_DEFAULTS.uptakeH,
    voided: false,
    patient: true,
    gantryCredit: 0,
    simultaneous: 1,
  };
  switch (preset) {
    case 'scanner':
      return { ...base, delayH: TG108_DEFAULTS.uptakeH, durationH: TG108_DEFAULTS.imagingH, voided: true };
    case 'post':
      return { ...base, delayH: TG108_DEFAULTS.uptakeH + TG108_DEFAULTS.imagingH, durationH: 0.5, voided: true };
    case 'rb82':
      // rest + stress, 740 MBq each (3D) — TG-108 "Rb-82 myocardial perfusion PET studies"; infused on the scanner
      return { ...base, nuclide: 'Rb82', activityMBq: 2 * 740, delayH: 0, durationH: 0.5 };
    default:
      return base;
  }
}

export const PET_PRESETS: { id: PetPreset; label: string; help: string }[] = [
  { id: 'uptake', label: 'Uptake room (F-18 FDG)', help: 'From injection, for the uptake time t_U; no voiding (TG-108 Eq. 2).' },
  { id: 'scanner', label: 'PET scanner (F-18 FDG)', help: 'After t_U of decay, for the imaging time t_I; voided ×0.85 (TG-108 Eq. 9).' },
  { id: 'post', label: 'Post-scan waiting', help: 'After uptake + imaging; voided. Only if patients stay in the clinic after the scan.' },
  { id: 'rb82', label: 'Rb-82 cardiac (rest + stress)', help: '2 × 740 MBq Rb-82 infused on the scanner (3D); 76 s half-life.' },
];

/** Decay during a stay of t hours: R_t = 1.443 (T½/t)(1 − e^(−0.693 t/T½)) (TG-108 Eq. 1). */
export function reductionFactor(tH: number, halfLifeH: number): number {
  if (!(tH > 0)) return 1;
  const x = (Math.LN2 * tH) / halfLifeH;
  return (1 - Math.exp(-x)) / x;
}

/** Decay before arrival: F = e^(−0.693 t/T½) (TG-108 F_U). */
export function decayFactor(tH: number, halfLifeH: number): number {
  return Math.exp((-Math.LN2 * Math.max(0, tH)) / halfLifeH);
}

/** Dose-rate constant used for the source, µSv·m²/MBq·h. */
export function petDoseConstant(p: PetParams, data: PetData): number {
  const n = data.nuclides[p.nuclide];
  if (!p.patient) return n.gamma;
  return p.nuclide === 'F18' ? data.patientConstantF18 : n.gamma * (1 - data.bodyAbsorption);
}

export interface PetWeekly {
  /** weekly dose at 1 m, mSv·m² (µSv/1000) */
  doseAt1m: number;
  /** dose in the worst single hour at 1 m, mSv·m², for `simultaneous` patients */
  hourAt1m: number;
  constant: number;
  fDelay: number;
  Rt: number;
  fVoid: number;
  errors: string[];
  warnings: string[];
  text: string;
}

const r3 = (v: number) => +v.toPrecision(3);

/** Weekly dose at 1 m from one PET source location (TG-108 Eqs. 2–3 and 9). N = patients per week. */
export function petWeeklyAt1m(p: PetParams | undefined, N: number | null, data: PetData): PetWeekly {
  const errors: string[] = [];
  const warnings: string[] = [];
  const q = p ?? defaultPetParams();
  const n = data.nuclides[q.nuclide];
  if (!n) errors.push('Unknown radionuclide.');
  if (!(q.activityMBq && q.activityMBq > 0)) errors.push('Enter the administered activity per patient (MBq).');
  if (!(q.durationH && q.durationH > 0)) errors.push('Enter the time each patient spends at this location.');
  if (!(N && N > 0)) errors.push('Enter the number of patients per week (N).');
  if (!(q.delayH >= 0)) errors.push('Time from injection must be zero or more.');
  if (!(q.gantryCredit >= 0 && q.gantryCredit < 1)) errors.push('Scanner shielding credit must be between 0 and 1 (e.g. 0.15).');
  if (n && !(n.gamma > 0)) errors.push(`Enter the dose-rate constant Γ for ${n.name} in Project › Data tables › PET (it is not in TG-108).`);
  const empty = { doseAt1m: 0, hourAt1m: 0, constant: 0, fDelay: 1, Rt: 1, fVoid: 1, errors, warnings, text: '' };
  if (errors.length) return empty;
  const T12 = n.halfLifeMin / 60;
  const t = q.durationH!;
  const constant = petDoseConstant(q, data);
  const fDelay = decayFactor(q.delayH, T12);
  const Rt = reductionFactor(t, T12);
  const fVoid = q.voided ? data.voidFraction : 1;
  const credit = 1 - (q.gantryCredit || 0);
  const perPatient = constant * q.activityMBq! * fVoid * fDelay * t * Rt * credit; // µSv·m² per patient
  const t1 = Math.min(1, t);
  const hour = (q.simultaneous || 1) * constant * q.activityMBq! * fVoid * fDelay * t1 * reductionFactor(t1, T12) * credit;
  const parts = [
    `${constant} µSv·m²/MBq·h${q.patient ? (q.nuclide === 'F18' ? ' (F-18 patient constant)' : ` (Γ ${n.gamma} × (1 − ${data.bodyAbsorption}))`) : ' (unattenuated Γ)'}`,
    `${N} pt/wk`,
    `${q.activityMBq} MBq ${n.name}`,
    ...(q.voided ? [`voided ${data.voidFraction}`] : []),
    ...(q.delayH > 0 ? [`decay before arrival ${r3(fDelay)} (${r3(q.delayH * 60)} min)`] : []),
    `${r3(t * 60)} min`,
    `R_t ${r3(Rt)}`,
    ...(q.gantryCredit ? [`scanner credit (1 − ${q.gantryCredit})`] : []),
  ];
  return {
    doseAt1m: (perPatient * N!) / 1000,
    hourAt1m: hour / 1000,
    constant,
    fDelay,
    Rt,
    fVoid,
    errors,
    warnings,
    text: `${parts.join(' × ')} = ${r3(perPatient * N!)} µSv/wk at 1 m`,
  };
}

/** Fla. Admin. Code 64E-5.312(1)(c) (same as NRC 10 CFR 20.1301(a)(2), TG-108 "Regulatory limits"): no more than 0.02 mSv in any one hour in unrestricted areas. */
export const HOURLY_LIMIT_MSV = 0.02;
