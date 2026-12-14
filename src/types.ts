import type { DataTables, DbtMix, DistributionId, MaterialId } from './ncrp147';
import type { LengthUnit } from './units';
import type { Branding } from './branding';
import type { ConstructionNote } from './notes';
import type { DentalParams } from './dental';
import type { CbctWorkload } from './cbct';
import type { DexaParams } from './dexa';
import type { PetParams } from './pet';
import type { NmParams } from './nm';

export interface Point {
  x: number;
  y: number;
}

export type ImageKind = 'plan' | 'elevation' | 'section' | 'scatter' | 'other';

export interface PlanImage {
  id: string;
  name: string;
  kind: ImageKind;
  /** data URL */
  src: string;
  width: number;
  height: number;
  /** Calibration: a line on the image of known real length. */
  scale: { p1: Point; p2: Point; lengthM: number } | null;
  /** Manufacturer scatter (isodose) map digitized on this image */
  scatter?: ScatterMapData;
}

/**
 * A manufacturer isodose / scatter plot, digitized by clicking points on the contours.
 * Values are air kerma in `valueUnit` per `perUnit` (e.g. µGy per scan, µGy per 100 mAs).
 */
export interface ScatterMapData {
  /** which plane the plot shows */
  view: 'plan' | 'elevation';
  /** isocenter */
  origin: Point | null;
  /** a point along the table axis from the isocenter (toward the couch) */
  axisEnd: Point | null;
  valueUnit: 'nGy' | 'µGy' | 'mGy';
  perUnit: string;
  /** reflect samples across the table axis (left/right symmetric plot) */
  mirrorLR: boolean;
  /** reflect samples across the gantry plane (head/foot symmetric plot) */
  mirrorFB: boolean;
  points: { id: string; p: Point; value: number }[];
}

export interface Measurement {
  id: string;
  imageId: string;
  name: string;
  p1: Point;
  p2: Point;
  color: string;
}

export type BarrierLocation = 'wall' | 'door' | 'window' | 'floor' | 'ceiling' | 'other';

export type DistanceSpec =
  | { mode: 'auto'; offsetM: number }
  | { mode: 'measurement'; measurementId: string | null; offsetM: number }
  | { mode: 'manual'; valueM: number | null; offsetM: number };

/** Which point of a source a distance is measured from. */
export type SourceRole = 'patient' | 'tube' | 'axis';

/**
 * An exam position / x-ray source in the room, e.g. "Table" or "Wall bucky".
 * Placed as markers on one or more drawings (plan and elevation).
 *  - patient point: scatter origin (used for secondary radiation)
 *  - tube point:    focal spot (used for primary; falls back to patient point)
 */
export interface Source {
  id: string;
  name: string;
  distribution: DistributionId;
  color: string;
  /** Patients/week for this source; null = use the room's N */
  NOverride: number | null;
  /**
   * How this source's radiation is calculated:
   *  ncrp  – NCRP 147 workload distribution (K¹ per patient × N)
   *  ctDlp – NCRP 147 CT method from DLP (secondary only)
   *  map   – manufacturer scatter map(s) (secondary only)
   *  cbct  – dental / maxillofacial cone-beam CT: vendor scatter per scan at 1 m × scans/week (secondary only)
   *  dexa  – bone densitometry (DXA): scatter rate at 1 m × beam-on time per week (NCRP 147 Sec. 5.7; secondary only)
   *  pet   – PET radiopharmaceutical patient (AAPM TG-108): 511 keV annihilation radiation from the patient
   *  nm    – nuclear medicine patient or source (Tc-99m, I-123, I-131, Tl-201, Ga-67, In-111, Lu-177)
   */
  method?: 'ncrp' | 'ctDlp' | 'map' | 'dental' | 'cbct' | 'dexa' | 'pet' | 'nm';
  /** nuclear medicine location (method nm) */
  nm?: NmParams;
  /** PET patient location (method pet) */
  pet?: PetParams;
  /** CBCT protocols (method cbct) */
  cbct?: CbctWorkload;
  /** bone densitometry unit (method dexa) */
  dexa?: DexaParams;
  /** dental units (NCRP 145) */
  dental?: DentalParams;
  ct?: CtWorkload;
  maps?: { imageId: string; perWeek: number | null }[];
  /** transmission fits for ctDlp / map sources */
  transmission?: { basis: 'ctSecondary' | 'kvpPrimary' | 'kvpSecondary' | 'distribution'; kvp: number };
  /** mirror the room drawing relative to the scatter map (handedness) */
  mapMirror?: boolean;
  /** DBT sources: views per patient by view type (Yang 2017) */
  dbtMix?: DbtMix;
  points: { imageId: string; role: SourceRole; p: Point }[];
}

export interface CtWorkload {
  headPerWeek: number | null;
  bodyPerWeek: number | null;
  /** DLP per procedure (mGy·cm); null = use the data-table default */
  dlpHead: number | null;
  dlpBody: number | null;
  /** apply the NCRP 147 contrast-repeat factor (×1.4 by default) */
  contrast: boolean;
}

/** A barrier drawn on a drawing as a line segment (wall face, floor line…). */
export interface BarrierGeometry {
  imageId: string;
  p1: Point;
  p2: Point;
}

export interface Contribution {
  id: string;
  label: string;
  kind: 'primary' | 'secondary';
  /** Source (exam position) this contribution comes from. When set, its workload distribution and N are used. */
  sourceId: string | null;
  /** Workload distribution (used when sourceId is null) */
  distribution: DistributionId;
  /** Use factor (primary only) */
  U: number;
  /** Preshielding from image receptor (primary only) */
  preshield: 'none' | 'bucky' | 'crossTable';
  /** Secondary: which Ksec column */
  scatter: 'side' | 'fwdBack';
  /**
   * Secondary only: this radiation reaches only the part of the barrier OUTSIDE the primary beam
   * (e.g. scatter from the patient at the wall bucky, which the image receptor blocks inside the beam).
   * When set, the barrier is solved for two zones (primary-beam area / rest of the barrier) and the
   * thicker result governs — NCRP 147 Sec. 5.3.3.
   */
  outsidePrimary?: boolean;
  distance: DistanceSpec;
}

export interface ExistingLayer {
  id: string;
  material: MaterialId;
  mm: number;
  note: string;
  /** concrete only: density in lb/ft³ (default standard-weight, 147) */
  densityPcf?: number | null;
}

export interface Barrier {
  id: string;
  name: string;
  location: BarrierLocation;
  adjacentArea: string;
  controlled: boolean;
  T: number;
  /** Material for which the required (added) thickness is solved */
  material: MaterialId;
  /** when material is concrete: density in lb/ft³ (default standard-weight, 147) */
  concreteDensityPcf?: number | null;
  existing: ExistingLayer[];
  contributions: Contribution[];
  geometry: BarrierGeometry | null;
  /**
   * Floor and ceiling barriers only: floor-to-floor height of the story, m (includes the slab).
   *  floor:   floor of the ROOM BELOW up to this room's floor
   *  ceiling: this room's floor up to the floor of the ROOM ABOVE
   * When set, the barrier line is drawn on THIS room's floor and every distance (drawn, measured or
   * typed) is the source's height above it; the story height is then added (floor: h + H) or the
   * height subtracted from it (ceiling: H − h) before the NCRP 147 Sec. 4.2 offset (−1.7 m / +0.5 m).
   * Null/absent: the line is drawn on the floor of the adjacent room directly (original method).
   */
  storyHeightM?: number | null;
  /**
   * Name of an occupied point that other barriers also face (e.g. "Corridor 110"). Barriers with the same name are
   * one point: the doses through all of them are added and they share its design goal (calc.ts sharedAllocation).
   */
  sharedPoint?: string | null;
  notes: string;
}

export interface ProjectInfo {
  title: string;
  facility: string;
  address: string;
  room: string;
  client: string;
  preparedBy: string;
  credentials: string;
  date: string;
  equipment: string;
  reportNumber: string;
}

export type RoomType = 'rad' | 'chest' | 'dental' | 'fluoro' | 'rf' | 'cardiac' | 'peripheral' | 'neuro' | 'ct' | 'cbct' | 'dexa' | 'mammo' | 'pet' | 'nm';

export interface Project {
  version: 1;
  /** Library id (browser storage); assigned when missing */
  id?: string;
  /** Radiographic, fluoroscopy, or rad/fluoro (R&F) room */
  roomType: RoomType;
  info: ProjectInfo;
  displayUnit: LengthUnit;
  /** Patients per week for the room (N) */
  patientsPerWeek: number | null;
  workloadNote: string;
  /**
   * X-ray sources: share of the weekly workload delivered in the busiest hour, %, for the
   * 0.02 mSv-in-any-hour check (Fla. Admin. Code 64E-5.312(1)(c)). null/invalid = check not done.
   */
  xrayBusiestHourPercent: number | null;
  images: PlanImage[];
  measurements: Measurement[];
  sources: Source[];
  barriers: Barrier[];
  assumptions: string;
  data: DataTables;
  /** Company branding for the report */
  branding: Branding;
  /** Standard construction notes printed with the recommendations */
  constructionNotes: ConstructionNote[];
  /** Design checklist state, keyed by checklist item id */
  checklist: Record<string, { checked: boolean; na: boolean; note: string }>;
}
