import { CT_SECONDARY, KVP_PRIMARY, KVP_SECONDARY, type KvpFit } from './kvpFits';
import { defaultDentalData, type DentalData } from './dental';
import { defaultPetData, type PetData } from './pet';
import { defaultNmData, type NmData } from './nm';
// NCRP Report No. 147 (2004), "Structural Shielding Design for Medical X-Ray
// Imaging Facilities" — default data tables used by the calculation engine.
//
// Provenance:
//  - Kp1 (Table 4.5), Ksec1 (Table 4.7, leakage+side / leakage+fwd-back), primary (Table B.1) and
//    secondary (Table C.1) Archer fits for all six materials, fits by kVp (Tables A.1, C.1),
//    preshielding (Table 4.6), occupancy (Table 4.1), use factors (Table 4.4), design goals (Sec. 1.4)
//    and the CT DLP method (Sec. 5.6) — checked against the NCRP 147 report (AAPM member copy).
//  - Originally loaded from the user's fitting_parameters.xlsx; where that file disagrees with the
//    report, the report wins (SPREADSHEET_CORRECTIONS). A test checks both.
//  - Values not tabulated in NCRP 147 are derived and listed in DERIVED_DEFAULTS.
// Every value is editable per project (Project > Data tables) and printed in the report.

export type MaterialId = 'lead' | 'concrete' | 'gypsum' | 'steel' | 'glass' | 'wood';

export interface Fit {
  /** Archer fitting parameters, alpha and beta in mm^-1, gamma dimensionless */
  alpha: number;
  beta: number;
  gamma: number;
}

/** Two-layer tenth-value model (CNSC REGDOC-2.5.6 Eq. 1), thicknesses in mm: B = 10^(−x/TVL1) to TVL1, then TVL2 per decade. */
export interface TvlFit {
  tvl1: number;
  tvl2: number;
}

/**
 * Tabulated broad-beam transmission: thicknesses (mm) at falling transmissions, interpolated log-linearly (B(0) = 1;
 * past the last point the last segment's slope continues). Used for Smith & Stabin (2012) lead HVL/QVL/TVL/CVL/MVL.
 */
export interface TableFit {
  points: [number, number][];
}

/** Any transmission model the engine can solve: an Archer fit, a first/second TVL pair or a table. */
export type TxFit = Fit | TvlFit | TableFit;
export const isTvlFit = (f: TxFit): f is TvlFit => 'tvl1' in f;
export const isTableFit = (f: TxFit): f is TableFit => 'points' in f;

export interface MaterialInfo {
  id: MaterialId;
  name: string;
  short: string;
}

export const MATERIALS: MaterialInfo[] = [
  { id: 'lead', name: 'Lead', short: 'Pb' },
  { id: 'concrete', name: 'Concrete (standard-weight)', short: 'concrete' },
  { id: 'gypsum', name: 'Gypsum wallboard', short: 'gypsum' },
  { id: 'steel', name: 'Steel', short: 'steel' },
  { id: 'glass', name: 'Plate glass', short: 'glass' },
  { id: 'wood', name: 'Wood', short: 'wood' },
];

export const materialName = (id: MaterialId) => MATERIALS.find((m) => m.id === id)?.name ?? id;

export type DistributionId =
  | 'rad_all'
  | 'rad_chest_bucky'
  | 'rad_floor_other'
  | 'fluoro_rf'
  | 'rad_rf'
  | 'chest_room'
  | 'cardiac_angio'
  | 'periph_angio'
  | 'neuro_angio'
  | 'mammo'
  | 'dbt';

/**
 * Workload distributions whose primary beam NCRP 147 treats as fully intercepted by the
 * image receptor: they contribute secondary radiation (leakage + scatter) only.
 */
export const SECONDARY_ONLY: DistributionId[] = ['fluoro_rf', 'cardiac_angio', 'periph_angio', 'neuro_angio', 'mammo', 'dbt'];
export const isSecondaryOnly = (d: DistributionId) => SECONDARY_ONLY.includes(d);

export interface DistributionData {
  id: DistributionId;
  name: string;
  /** Unshielded primary air kerma per patient at 1 m, mGy/patient (Table 5.1). null = not applicable / not populated */
  kp1: number | null;
  /** Secondary (leakage + side scatter) air kerma per patient at 1 m, mGy/patient (Table 4.7) */
  ksecSide: number | null;
  /** Secondary (leakage + forward/backscatter) air kerma per patient at 1 m, mGy/patient (Table 4.7) */
  ksecFwdBack: number | null;
  /** Primary transmission fit parameters by material (Appendix A, Table A.1) */
  primaryFit: Partial<Record<MaterialId, Fit>>;
  /** Secondary transmission fit parameters by material (Appendix C, Table C.1) */
  secondaryFit: Partial<Record<MaterialId, Fit>>;
}

export interface OccupancyPreset {
  T: number;
  label: string;
  examples: string;
}

export interface UsePreset {
  label: string;
  distribution: DistributionId;
  U: number;
}

/** NCRP 147 CT secondary-radiation method (Sec. 5.6). All values editable; verify against the report. */
export interface CtParams {
  /** scatter air kerma at 1 m per unit DLP, head scans (cm⁻¹) */
  kappaHead: number;
  /** scatter air kerma at 1 m per unit DLP, body scans (cm⁻¹) */
  kappaBody: number;
  /** multiplier applied to body scans (body DLP referenced to the 32 cm phantom) */
  bodyFactor: number;
  /** multiplier for contrast-enhanced repeat scans */
  contrastFactor: number;
  /** typical DLP per procedure, mGy·cm */
  dlpHead: number;
  dlpBody: number;
}

/** DBT scatter data (Yang et al.). All values editable. */
export interface DbtParams {
  /** unshielded scatter air kerma at 1 m per view, mGy/view (Yang 2017, Table 9) */
  perView: { cc2d: number; t2d: number; a2d: number; cc3d: number; t3d: number; a3d: number };
  /** unshielded scatter air kerma at 1 m per patient toward the floor / ceiling, mGy/patient (Yang 2016) */
  floorPerPatient: number;
  ceilingPerPatient: number;
}

export type DbtMix = DbtParams['perView'];

export const DBT_VIEW_LABELS: Record<keyof DbtMix, string> = {
  cc2d: 'CC 2D',
  t2d: 'Oblique toward 2D',
  a2d: 'Oblique away 2D',
  cc3d: 'CC 3D',
  t3d: 'Oblique toward 3D',
  a3d: 'Oblique away 3D',
};

/** Views per patient (Yang 2017 example: both breasts; MLO views split ±45°, so half are "toward" any side wall). */
export const DBT_MIX_PRESETS: { id: string; label: string; mix: DbtMix }[] = [
  { id: 'combo', label: '2D + 3D (combo) screening', mix: { cc2d: 2, t2d: 1, a2d: 1, cc3d: 2, t3d: 1, a3d: 1 } },
  { id: '3d', label: '3D only (synthesized 2D)', mix: { cc2d: 0, t2d: 0, a2d: 0, cc3d: 2, t3d: 1, a3d: 1 } },
  { id: '2d', label: '2D only (digital mammography)', mix: { cc2d: 2, t2d: 1, a2d: 1, cc3d: 0, t3d: 0, a3d: 0 } },
];

export interface DataTables {
  designGoals: { controlled: number; uncontrolled: number }; // mGy/week air kerma
  occupancy: OccupancyPreset[];
  distributions: Record<DistributionId, DistributionData>;
  usePresets: UsePreset[];
  /** Preshielding (Table 4.6) — equivalent thickness in mm, by material */
  preshield: {
    bucky: Partial<Record<MaterialId, number>>;
    crossTable: Partial<Record<MaterialId, number>>;
  };
  ct: CtParams;
  dbt: DbtParams;
  /** Archer fits by tube potential (CT and scatter-map sources) */
  kvpPrimary: KvpFit[];
  kvpSecondary: KvpFit[];
  /** CT scanner secondary radiation, lead & concrete (NCRP 147 Figs. A.2, A.3) */
  ctSecondary: KvpFit[];
  /** Dental units (NCRP 145 Tables F.4a / F.4b) */
  dental: DentalData;
  /** PET (AAPM TG-108): nuclides, patient dose-rate constant, 511 keV fits */
  pet: PetData;
  /** General nuclear medicine: nuclide Γ, RIB layers, Monte Carlo fits */
  nm: NmData;
  verification: {
    verified: boolean;
    by: string;
    date: string;
    note: string;
  };
}

export function defaultDataTables(): DataTables {
  return {
    designGoals: { controlled: 0.1, uncontrolled: 0.02 },
    occupancy: [
      {
        T: 1,
        label: '1 (full)',
        examples:
          'Administrative/clerical offices; laboratories, pharmacies and other work areas fully occupied by an individual; receptionist areas, attended waiting rooms, children’s indoor play areas, adjacent x-ray rooms, film reading areas, nurses’ stations, x-ray control rooms',
      },
      { T: 1 / 2, label: '1/2', examples: 'Rooms used for patient examinations and treatments' },
      { T: 1 / 5, label: '1/5', examples: 'Corridors, patient rooms, employee lounges, staff rest rooms' },
      { T: 1 / 8, label: '1/8', examples: 'Corridor doors' },
      {
        T: 1 / 20,
        label: '1/20',
        examples:
          'Public toilets, unattended vending areas, storage rooms, outdoor areas with seating, unattended waiting rooms, patient holding areas',
      },
      {
        T: 1 / 40,
        label: '1/40',
        examples:
          'Outdoor areas with only transient pedestrian or vehicular traffic, unattended parking lots, vehicular drop-off areas (unattended), attics, stairways, unattended elevators, janitor’s closets',
      },
    ],
    distributions: {
      rad_all: {
        id: 'rad_all',
        name: 'Rad Room (all barriers)',
        kp1: 7.5, // derived: chest bucky 2.3 + floor/other 5.2 (not tabulated in NCRP 147)
        ksecSide: 0.034,
        ksecFwdBack: 0.049,
        primaryFit: {
          lead: { alpha: 2.346, beta: 15.9, gamma: 0.4982 },
          concrete: { alpha: 0.03626, beta: 0.1429, gamma: 0.4932 },
          gypsum: { alpha: 0.0142, beta: 0.05781, gamma: 0.7445 },
          steel: { alpha: 0.2163, beta: 3.101, gamma: 0.5745 },
          glass: { alpha: 0.03907, beta: 0.1069, gamma: 0.594 },
          wood: { alpha: 0.007616, beta: 0.000767, gamma: 1.027 },
        },
        secondaryFit: {
          lead: { alpha: 2.298, beta: 17.38, gamma: 0.6193 },
          concrete: { alpha: 0.0361, beta: 0.1433, gamma: 0.56 },
          gypsum: { alpha: 0.0138, beta: 0.057, gamma: 0.7937 },
          steel: { alpha: 0.2191, beta: 3.49, gamma: 0.7358 },
          glass: { alpha: 0.03873, beta: 0.1054, gamma: 0.6397 },
          wood: { alpha: 0.007552, beta: 0.000737, gamma: 1.044 },
        },
      },
      rad_chest_bucky: {
        id: 'rad_chest_bucky',
        name: 'Rad Room (chest bucky)',
        kp1: 2.3,
        ksecSide: 0.0053,
        ksecFwdBack: 0.0073,
        primaryFit: {
          lead: { alpha: 2.264, beta: 13.08, gamma: 0.56 },
          concrete: { alpha: 0.03552, beta: 0.1177, gamma: 0.6007 },
          gypsum: { alpha: 0.01278, beta: 0.04848, gamma: 0.8609 },
          steel: { alpha: 0.2179, beta: 2.677, gamma: 0.7209 },
          glass: { alpha: 0.03762, beta: 0.09751, gamma: 0.7867 },
          wood: { alpha: 0.007142, beta: 0.000308, gamma: 1.617 },
        },
        secondaryFit: {
          lead: { alpha: 2.256, beta: 13.8, gamma: 0.8837 },
          concrete: { alpha: 0.0356, beta: 0.1079, gamma: 0.7705 },
          gypsum: { alpha: 0.0127, beta: 0.0445, gamma: 1.049 },
          steel: { alpha: 0.2211, beta: 2.836, gamma: 1.123 },
          glass: { alpha: 0.03749, beta: 0.0871, gamma: 0.9086 },
          wood: { alpha: 0.007058, beta: 0.000229, gamma: 1.875 },
        },
      },
      rad_floor_other: {
        id: 'rad_floor_other',
        name: 'Rad Room (floor or other barriers)',
        kp1: 5.2,
        ksecSide: 0.023,
        ksecFwdBack: 0.033,
        primaryFit: {
          lead: { alpha: 2.651, beta: 16.56, gamma: 0.4585 },
          concrete: { alpha: 0.03994, beta: 0.1448, gamma: 0.4231 },
          gypsum: { alpha: 0.01679, beta: 0.06124, gamma: 0.7356 },
          steel: { alpha: 0.2535, beta: 2.74, gamma: 0.4297 },
          glass: { alpha: 0.04361, beta: 0.1082, gamma: 0.5463 },
          wood: { alpha: 0.007915, beta: 0.00088, gamma: 0.979 },
        },
        secondaryFit: {
          lead: { alpha: 2.513, beta: 17.34, gamma: 0.4994 },
          concrete: { alpha: 0.0392, beta: 0.1464, gamma: 0.4486 },
          gypsum: { alpha: 0.0164, beta: 0.0608, gamma: 0.7472 },
          steel: { alpha: 0.244, beta: 3.012, gamma: 0.5019 },
          glass: { alpha: 0.04299, beta: 0.107, gamma: 0.5538 },
          wood: { alpha: 0.007887, beta: 0.000877, gamma: 0.98 },
        },
      },
      fluoro_rf: {
        id: 'fluoro_rf',
        name: 'Fluoroscopy tube (R&F room)',
        kp1: null, // not applicable: fluoroscopy primary beam is intercepted by the image receptor (NCRP 147)
        ksecSide: 0.32,
        ksecFwdBack: 0.46,
        primaryFit: {
          lead: { alpha: 2.347, beta: 12.67, gamma: 0.6149 },
          concrete: { alpha: 0.03616, beta: 0.09721, gamma: 0.5186 },
          gypsum: { alpha: 0.0134, beta: 0.04283, gamma: 0.8796 },
          steel: { alpha: 0.2323, beta: 2.19, gamma: 0.6509 },
          glass: { alpha: 0.03901, beta: 0.08588, gamma: 0.8081 },
          wood: { alpha: 0.007089, beta: 0.000474, gamma: 1.58 },
        },
        secondaryFit: {
          lead: { alpha: 2.322, beta: 12.91, gamma: 0.7575 },
          concrete: { alpha: 0.0363, beta: 0.0936, gamma: 0.5955 },
          gypsum: { alpha: 0.0133, beta: 0.041, gamma: 0.9566 },
          steel: { alpha: 0.2331, beta: 2.213, gamma: 0.8051 },
          glass: { alpha: 0.03886, beta: 0.08091, gamma: 0.852 },
          wood: { alpha: 0.007057, beta: 0.000422, gamma: 1.664 },
        },
      },
      rad_rf: {
        id: 'rad_rf',
        name: 'Rad tube (R&F room)',
        kp1: 5.9,
        ksecSide: 0.029,
        ksecFwdBack: 0.04,
        primaryFit: {
          lead: { alpha: 2.295, beta: 13, gamma: 0.5573 },
          concrete: { alpha: 0.03549, beta: 0.1164, gamma: 0.5774 },
          gypsum: { alpha: 0.013, beta: 0.04778, gamma: 0.8485 },
          steel: { alpha: 0.2126, beta: 2.568, gamma: 0.6788 },
          glass: { alpha: 0.03778, beta: 0.09365, gamma: 0.7483 },
          wood: { alpha: 0.007162, beta: 0.000411, gamma: 1.541 },
        },
        secondaryFit: {
          lead: { alpha: 2.272, beta: 13.6, gamma: 0.7184 },
          concrete: { alpha: 0.0356, beta: 0.1114, gamma: 0.662 },
          gypsum: { alpha: 0.0129, beta: 0.0457, gamma: 0.9355 },
          steel: { alpha: 0.2149, beta: 2.695, gamma: 0.8768 },
          glass: { alpha: 0.03762, beta: 0.08857, gamma: 0.8087 },
          wood: { alpha: 0.007102, beta: 0.000345, gamma: 1.698 },
        },
      },
      // Dedicated chest unit (NCRP 147 Tables 4.5, 4.7, B.1, C.1; worked example Sec. 5.2)
      chest_room: {
        id: 'chest_room',
        name: 'Chest Room (dedicated chest unit)',
        kp1: 1.2,
        ksecSide: 0.0027,
        ksecFwdBack: 0.0036,
        primaryFit: {
          lead: { alpha: 2.283, beta: 10.74, gamma: 0.637 },
          concrete: { alpha: 0.03622, beta: 0.07766, gamma: 0.5404 },
          gypsum: { alpha: 0.01286, beta: 0.03505, gamma: 0.9356 },
          steel: { alpha: 0.25, beta: 1.989, gamma: 0.7721 },
          glass: { alpha: 0.03866, beta: 0.07721, gamma: 0.9843 },
          wood: { alpha: 0.00765, beta: -0.00098, gamma: 0.08083 },
        },
        secondaryFit: {
          lead: { alpha: 2.288, beta: 9.848, gamma: 1.054 },
          concrete: { alpha: 0.0364, beta: 0.0659, gamma: 0.7543 },
          gypsum: { alpha: 0.013, beta: 0.0297, gamma: 1.195 },
          steel: { alpha: 0.2518, beta: 1.829, gamma: 1.273 },
          glass: { alpha: 0.03866, beta: 0.0627, gamma: 1.128 },
          wood: { alpha: 0.007485, beta: -0.00081, gamma: 0.09459 },
        },
      },
      cardiac_angio: {
        id: 'cardiac_angio',
        name: 'Cardiac angiography',
        kp1: null, // not applicable: primary beam is intercepted by the image receptor (NCRP 147)
        ksecSide: 2.7,
        ksecFwdBack: 3.8,
        primaryFit: {
          lead: { alpha: 2.389, beta: 14.26, gamma: 0.5948 },
          concrete: { alpha: 0.03717, beta: 0.1087, gamma: 0.4879 },
          gypsum: { alpha: 0.01409, beta: 0.04814, gamma: 0.8419 },
          steel: { alpha: 0.2533, beta: 2.461, gamma: 0.6243 },
          glass: { alpha: 0.04025, beta: 0.09482, gamma: 0.7523 },
          wood: { alpha: 0.007303, beta: 0.000722, gamma: 1.204 },
        },
        secondaryFit: {
          lead: { alpha: 2.354, beta: 14.94, gamma: 0.7481 },
          concrete: { alpha: 0.0371, beta: 0.1067, gamma: 0.5733 },
          gypsum: { alpha: 0.0139, beta: 0.0464, gamma: 0.9185 },
          steel: { alpha: 0.253, beta: 2.592, gamma: 0.7999 },
          glass: { alpha: 0.04001, beta: 0.0903, gamma: 0.8019 },
          wood: { alpha: 0.007266, beta: 0.000674, gamma: 1.235 },
        },
      },
      periph_angio: {
        id: 'periph_angio',
        name: 'Peripheral angiography',
        kp1: null, // not applicable: primary beam is intercepted by the image receptor (NCRP 147)
        ksecSide: 0.66,
        ksecFwdBack: 0.95,
        primaryFit: {
          lead: { alpha: 2.728, beta: 18.52, gamma: 0.4614 },
          concrete: { alpha: 0.04292, beta: 0.1538, gamma: 0.4236 },
          gypsum: { alpha: 0.01774, beta: 0.06449, gamma: 0.7158 },
          steel: { alpha: 0.367, beta: 3.26, gamma: 0.5036 },
          glass: { alpha: 0.04642, beta: 0.1203, gamma: 0.5763 },
          wood: { alpha: 0.008103, beta: 0.000844, gamma: 0.9754 },
        },
        secondaryFit: {
          lead: { alpha: 2.661, beta: 19.54, gamma: 0.5094 },
          concrete: { alpha: 0.04219, beta: 0.1559, gamma: 0.4472 },
          gypsum: { alpha: 0.01747, beta: 0.06422, gamma: 0.7299 },
          steel: { alpha: 0.3579, beta: 3.466, gamma: 0.56 },
          glass: { alpha: 0.04612, beta: 0.1198, gamma: 0.5907 },
          wood: { alpha: 0.008079, beta: 0.000847, gamma: 0.9742 },
        },
      },
      // NCRP 147 Tables 4.7 and C.1 footnote: "The data in this Table for Peripheral Angiography also apply
      // to Neuroangiography." -> neuro defaults are a copy of the peripheral angiography values.
      neuro_angio: {
        id: 'neuro_angio',
        name: 'Neuroangiography',
        kp1: null, // not applicable: primary beam is intercepted by the image receptor (NCRP 147)
        ksecSide: 0.66,
        ksecFwdBack: 0.95,
        primaryFit: {
          lead: { alpha: 2.728, beta: 18.52, gamma: 0.4614 },
          concrete: { alpha: 0.04292, beta: 0.1538, gamma: 0.4236 },
          gypsum: { alpha: 0.01774, beta: 0.06449, gamma: 0.7158 },
          steel: { alpha: 0.367, beta: 3.26, gamma: 0.5036 },
          glass: { alpha: 0.04642, beta: 0.1203, gamma: 0.5763 },
          wood: { alpha: 0.008103, beta: 0.000844, gamma: 0.9754 },
        },
        secondaryFit: {
          lead: { alpha: 2.661, beta: 19.54, gamma: 0.5094 },
          concrete: { alpha: 0.04219, beta: 0.1559, gamma: 0.4472 },
          gypsum: { alpha: 0.01747, beta: 0.06422, gamma: 0.7299 },
          steel: { alpha: 0.3579, beta: 3.466, gamma: 0.56 },
          glass: { alpha: 0.04612, beta: 0.1198, gamma: 0.5907 },
          wood: { alpha: 0.008079, beta: 0.000847, gamma: 0.9742 },
        },
      },
      mammo: {
        id: 'mammo',
        name: 'Mammography room (NCRP 147, 2D)',
        kp1: null, // not applicable: primary beam is intercepted by the image receptor (NCRP 147)
        // NCRP 147 Table 4.7 footnote f / Sec. 5.5: 0.036 for all barriers, from the isocenter
        // (Table 4.7 body values 0.011 side / 0.049 fwd-back are evaluated 1 m from tube and patient)
        ksecSide: 0.036,
        ksecFwdBack: 0.036,
        primaryFit: {
          lead: { alpha: 30.6, beta: 177.6, gamma: 0.3308 },
          concrete: { alpha: 0.2577, beta: 1.765, gamma: 0.3644 },
          gypsum: { alpha: 0.09148, beta: 0.709, gamma: 0.3459 },
          steel: { alpha: 5.998, beta: 42.91, gamma: 0.3927 },
          glass: { alpha: 0.2467, beta: 1.654, gamma: 0.3694 },
          wood: { alpha: 0.01914, beta: 0.04166, gamma: 0.2858 },
        },
        secondaryFit: {
          lead: { alpha: 29.91, beta: 184.4, gamma: 0.355 },
          concrete: { alpha: 0.2539, beta: 1.8411, gamma: 0.3924 },
          gypsum: { alpha: 0.0883, beta: 0.7526, gamma: 0.3786 },
          steel: { alpha: 5.798, beta: 44.12, gamma: 0.4124 },
          glass: { alpha: 0.2404, beta: 1.709, gamma: 0.3918 },
          wood: { alpha: 0.01888, beta: 0.04172, gamma: 0.2903 },
        },
      },
      // Digital breast tomosynthesis: Yang K, Schultz TJ, Li X, Liu B. J Radiol Prot 2017;37:230 (Hologic Selenia
      // Dimensions). Fits = Table 8 (DBT scatter transmission). ksecSide = typical 2D+3D screening exam from Table 9
      // (2 CC2D + 2 CC3D + T2D + T3D + A2D + A3D = 0.1048 mGy/patient); ksecFwdBack = floor value from
      // Yang, Li, Liu Med Phys 2016;43:1096 (0.164 mGy/patient). DBT sources compute walls from the per-view
      // data and exam mix, and floor/ceiling from the 2016 values (Project > Data tables > DBT).
      dbt: {
        id: 'dbt',
        name: 'Digital breast tomosynthesis (Yang 2016/2017)',
        kp1: null, // not applicable: primary beam is intercepted by the image receptor
        ksecSide: 0.1048,
        ksecFwdBack: 0.164,
        primaryFit: {
          lead: { alpha: 17.24, beta: 66.96, gamma: 0.2159 },
          concrete: { alpha: 0.1385, beta: 0.6029, gamma: 0.3138 },
          gypsum: { alpha: 0.0629, beta: 0.3191, gamma: 0.2934 },
          steel: { alpha: 3.384, beta: 13.95, gamma: 0.2834 },
          glass: { alpha: 0.1479, beta: 0.6545, gamma: 0.3063 },
          wood: { alpha: 0.0124, beta: 0.0131, gamma: 0.2146 },
        },
        secondaryFit: {
          lead: { alpha: 17.24, beta: 66.96, gamma: 0.2159 },
          concrete: { alpha: 0.1385, beta: 0.6029, gamma: 0.3138 },
          gypsum: { alpha: 0.0629, beta: 0.3191, gamma: 0.2934 },
          steel: { alpha: 3.384, beta: 13.95, gamma: 0.2834 },
          glass: { alpha: 0.1479, beta: 0.6545, gamma: 0.3063 },
          wood: { alpha: 0.0124, beta: 0.0131, gamma: 0.2146 },
        },
      },
    },
    usePresets: [
      { label: 'Chest bucky wall', distribution: 'rad_chest_bucky', U: 1 },
      { label: 'Floor', distribution: 'rad_floor_other', U: 0.89 },
      { label: 'Cross-table lateral wall', distribution: 'rad_floor_other', U: 0.09 },
      { label: 'Other primary wall (wall #3)', distribution: 'rad_floor_other', U: 0.02 },
      { label: 'R&F rad tube – floor (table bucky)', distribution: 'rad_rf', U: 1 },
      { label: 'Dedicated chest unit – chest wall', distribution: 'chest_room', U: 1 },
    ],
    preshield: {
      bucky: { lead: 0.85, concrete: 72, steel: 7, wood: 576, gypsum: 230, glass: 86.4 }, // glass derived: concrete × 1.2
      crossTable: { lead: 0.3, concrete: 30, steel: 2, wood: 240, gypsum: 96, glass: 36 }, // glass derived: concrete × 1.2
    },
    ct: {
      // NCRP 147 Eq. 5.5, 5.10 (body ×1.2), Sec. 5.6.1 (40% contrast repeats -> ×1.4), Table 5.2 DLPs
      kappaHead: 9e-5,
      kappaBody: 3e-4,
      bodyFactor: 1.2,
      contrastFactor: 1.4,
      dlpHead: 1200,
      dlpBody: 550,
    },
    dbt: {
      // Yang et al. J Radiol Prot 2017;37:230, Table 9 (mGy per view at 1 m)
      perView: { cc2d: 6.07e-3, t2d: 4.83e-2, a2d: 6.49e-3, cc3d: 7.85e-3, t3d: 1.43e-2, a3d: 7.89e-3 },
      // Yang, Li, Liu Med Phys 2016;43:1096, abstract (mGy per patient at 1 m)
      floorPerPatient: 0.164,
      ceilingPerPatient: 0.0366,
    },
    kvpPrimary: structuredClone(KVP_PRIMARY),
    kvpSecondary: structuredClone(KVP_SECONDARY),
    ctSecondary: structuredClone(CT_SECONDARY),
    dental: defaultDentalData(),
    pet: defaultPetData(),
    nm: defaultNmData(),
    verification: {
      verified: false,
      by: '',
      date: '',
      note: '',
    },
  };
}

/**
 * Built-in values that differ from the user's fitting_parameters.xlsx because the spreadsheet disagrees with
 * NCRP 147 itself (checked against the AAPM member copy of the report). The defaults follow NCRP 147.
 */
export const SPREADSHEET_CORRECTIONS = [
  { path: 'rad_chest_bucky.secondaryFit.gypsum.beta', value: 0.0445, spreadsheet: 0.045, ref: 'Table C.1' },
  { path: '_kvpPrimary.95.concrete.gamma', value: 0.4406, spreadsheet: 0.406, ref: 'Table A.1' },
  { path: '_kvpPrimary.55.glass.gamma', value: 0.5112, spreadsheet: 0.512, ref: 'Table A.1' },
  { path: '_kvpPrimary.70.glass.gamma', value: 0.5967, spreadsheet: 0.5987, ref: 'Table A.1' },
  { path: '_kvpPrimary.70.wood.gamma', value: 1.194, spreadsheet: 1.1194, ref: 'Table A.1' },
  { path: 'mammo.ksecSide', value: 0.036, spreadsheet: 0.011, ref: 'Table 4.7 footnote f / Sec. 5.5' },
  { path: 'mammo.ksecFwdBack', value: 0.036, spreadsheet: 0.049, ref: 'Table 4.7 footnote f / Sec. 5.5' },
] as const;

export const MAMMO_BASIS =
  'Mammography Ksec¹ = 0.036 mGy/patient for all barriers, measured from the isocenter of the unit (NCRP 147 Table 4.7 footnote f and Sec. 5.5: “a conservatively safe maximum value for all barriers for a standard four-view mammographic examination”). Table 4.7 itself lists 0.011 (side) and 0.049 (forward/back) evaluated 1 m from the tube and patient.';

/** Defaults that are not tabulated in the spreadsheet / NCRP 147 but derived from tabulated values. */
export const DERIVED_DEFAULTS = [
  {
    path: 'rad_all.kp1',
    value: 7.5,
    basis: 'Rad Room (all barriers) Kp¹ = chest bucky 2.3 + floor/other barriers 5.2 mGy/patient (both per patient at 1 m). Not tabulated in NCRP 147, which uses this distribution for secondary barriers.',
  },
  { path: '_preshield.bucky.glass', value: 86.4, basis: 'Plate-glass preshielding (bucky) = 72 mm concrete × 1.2 (concrete : plate glass equivalence).' },
  { path: '_preshield.crossTable.glass', value: 36, basis: 'Plate-glass preshielding (cross-table) = 30 mm concrete × 1.2.' },
] as const;

/**
 * Defaults from the user's fitting_parameters.xlsx that NCRP 147 does not tabulate (Table 4.6 gives lead, concrete and
 * steel only). Checked against the lead equivalent from the primary-beam fits; the report labels them.
 */
export const UNTABULATED_DEFAULTS = [
  {
    path: '_preshield.bucky.gypsum',
    value: 230,
    basis: 'Gypsum preshielding (bucky) 230 mm: not in NCRP 147 Table 4.6 (lead, concrete, steel). The 0.85 mm lead equivalent from the primary-beam fits is 224–233 mm, so about equal.',
  },
  {
    path: '_preshield.crossTable.gypsum',
    value: 96,
    basis: 'Gypsum preshielding (cross-table) 96 mm: not in NCRP 147 Table 4.6. The 0.3 mm lead equivalent from the primary-beam fits is 87–88 mm.',
  },
  {
    path: '_preshield.bucky.wood',
    value: 576,
    basis: 'Wood preshielding (bucky) 576 mm: not in NCRP 147 Table 4.6. The 0.85 mm lead equivalent from the primary-beam fits is 659–716 mm, so 576 mm is conservative.',
  },
  {
    path: '_preshield.crossTable.wood',
    value: 240,
    basis: 'Wood preshielding (cross-table) 240 mm: not in NCRP 147 Table 4.6. The 0.3 mm lead equivalent from the primary-beam fits is 351–382 mm, so 240 mm is conservative.',
  },
] as const;

export const TABLE_REFS = {
  designGoals: 'NCRP 147 Sec. 1.4',
  occupancy: 'NCRP 147 Table 4.1',
  kp1: 'NCRP 147 Table 4.5',
  ksec: 'NCRP 147 Table 4.7',
  use: 'NCRP 147 Table 4.4',
  primaryFit: 'NCRP 147 Table B.1',
  secondaryFit: 'NCRP 147 Table C.1',
  preshield: 'NCRP 147 Table 4.6',
  ct: 'NCRP 147 Sec. 5.6 / Table 5.2',
  dbt: 'Yang et al., J Radiol Prot 2017;37:230 (Tables 8, 9); Yang, Li, Liu, Med Phys 2016;43:1096',
  kvp: 'NCRP 147 Table A.1 (primary, by kVp) / Table C.1 (secondary, by kVp)',
  ctSecondary: 'NCRP 147 Figs. A.2 (lead) and A.3 (concrete), refit from Simpkin (1991)',
  dental: 'NCRP 145 Appendix F (Eqs. F.8–F.15; Tables F.2, F.3, F.4a, F.4b)',
  pet: 'AAPM TG-108 (Med Phys 2006;33:4) Tables I, II, V; patient dose-rate constant and voiding factor, Eqs. 1–12',
  nm: 'CNSC Radionuclide Information Booklet (2023; Ga-67 2016) Γ and lead/steel/concrete TVLs, REGDOC-2.5.6 Eqs. 1–2; Oumano et al., JACMP 2025;26:e70084 Table 2 Monte Carlo fits',
  distance: 'NCRP 147 Sec. 4.1.2',
};

/** List the values that differ between two data tables (ignores verification). */
export function dataDifferences(a: DataTables, b: DataTables): string[] {
  const out: string[] = [];
  const ne = (x: unknown, y: unknown) => JSON.stringify(x ?? null) !== JSON.stringify(y ?? null);
  if (ne(a.designGoals, b.designGoals)) out.push('Design goals');
  for (const id of Object.keys(b.distributions) as DistributionId[]) {
    const x = a.distributions[id];
    const y = b.distributions[id];
    if (!x) {
      out.push(`${y.name}: missing`);
      continue;
    }
    if (ne(x.kp1, y.kp1)) out.push(`${y.name}: Kp1`);
    if (ne(x.ksecSide, y.ksecSide)) out.push(`${y.name}: Ksec side`);
    if (ne(x.ksecFwdBack, y.ksecFwdBack)) out.push(`${y.name}: Ksec fwd/back`);
    for (const m of MATERIALS) {
      if (ne(x.primaryFit[m.id], y.primaryFit[m.id])) out.push(`${y.name}: primary fit, ${m.name}`);
      if (ne(x.secondaryFit[m.id], y.secondaryFit[m.id])) out.push(`${y.name}: secondary fit, ${m.name}`);
    }
  }
  if (ne(a.preshield, b.preshield)) out.push('Preshielding');
  if (ne(a.ct, b.ct)) out.push('CT (DLP method) parameters');
  if (ne(a.dbt, b.dbt)) out.push('DBT (Yang) scatter data');
  if (ne(a.kvpPrimary, b.kvpPrimary)) out.push('Primary-beam fits by kVp');
  if (ne(a.kvpSecondary, b.kvpSecondary)) out.push('Secondary fits by kVp');
  if (ne(a.ctSecondary, b.ctSecondary)) out.push('CT secondary fits');
  if (ne(a.dental, b.dental)) out.push('Dental fits (NCRP 145)');
  if (ne(a.pet, b.pet)) out.push('PET data (TG-108)');
  if (ne(a.nm, b.nm)) out.push('Nuclear medicine data');
  if (ne(a.usePresets.map((u) => u.U), b.usePresets.map((u) => u.U))) out.push('Use-factor presets');
  if (ne(a.occupancy.map((o) => o.T), b.occupancy.map((o) => o.T))) out.push('Occupancy presets');
  return out;
}

export const NEURO_BASIS =
  'Neuroangiography Ksec¹ and fit parameters = peripheral angiography values, per the NCRP 147 footnote to Tables 4.7 and C.1 (“The data in this Table for Peripheral Angiography also apply to Neuroangiography”).';

/** True while the neuroangiography data are still identical to the peripheral angiography data. */
export function neuroMatchesPeripheral(data: DataTables): boolean {
  const strip = (d?: DistributionData) => d && { k: [d.kp1, d.ksecSide, d.ksecFwdBack], p: d.primaryFit, s: d.secondaryFit };
  const n = data.distributions.neuro_angio;
  return !!n && JSON.stringify(strip(n)) === JSON.stringify(strip(data.distributions.periph_angio));
}

function getPath(data: DataTables, path: string): unknown {
  const [root, ...rest] = path.split('.');
  const start: any = root === '_preshield' ? data.preshield : (data.distributions as any)[root];
  return rest.reduce((o: any, k) => o?.[k], start);
}

/** Notes for built-in values that are derived or that deliberately differ from the spreadsheet, when the project still uses them. */
export function builtInValueNotes(
  data: DataTables,
  /** when given (e.g. in the report), only notes relevant to what was used */
  used?: { distributions: Set<DistributionId>; materials: Set<MaterialId>; preshielding: boolean },
): string[] {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const relevant = (path: string) => {
    if (!used) return true;
    const parts = path.split('.');
    const root = parts[0];
    if (root === '_preshield') return used.preshielding && used.materials.has(parts[2] as MaterialId);
    return used.distributions.has(root as DistributionId);
  };
  const notes: string[] = [];
  for (const o of DERIVED_DEFAULTS) if (relevant(o.path) && same(getPath(data, o.path), o.value)) notes.push(`Derived value: ${o.basis}`);
  for (const o of UNTABULATED_DEFAULTS) if (relevant(o.path) && same(getPath(data, o.path), o.value)) notes.push(`Derived value: ${o.basis}`);
  if ((!used || used.distributions.has('neuro_angio')) && neuroMatchesPeripheral(data)) notes.push(`Derived value: ${NEURO_BASIS}`);
  if ((!used || used.distributions.has('mammo')) && data.distributions.mammo?.ksecSide === 0.036 && data.distributions.mammo?.ksecFwdBack === 0.036)
    notes.push(`NCRP 147 basis: ${MAMMO_BASIS}`);
  return notes;
}

/**
 * Concrete density. NCRP 147 fits assume standard-weight concrete, 2.4 g/cm³ = 147 lb/ft³ (Sec. 2.3.5.1);
 * light-weight concrete is typically 1.8 g/cm³ = 115 lb/ft³ (Sec. 2.3.5.2). Attenuation scales with areal
 * density, so t_standard = t_actual × ρ / 147 (Table 4.8 gives the same 1.3× for light-weight concrete).
 */
export const STD_CONCRETE_PCF = 147;
export const CONCRETE_DENSITIES = [
  { pcf: 147, label: 'Standard-weight (147 lb/ft³, 2.4 g/cm³)' },
  { pcf: 115, label: 'Light-weight (115 lb/ft³, 1.8 g/cm³)' },
] as const;
export const concreteScale = (pcf?: number | null) => (pcf && pcf > 0 ? pcf : STD_CONCRETE_PCF) / STD_CONCRETE_PCF;
export const pcfToGcc = (pcf: number) => pcf * 0.0160185;
